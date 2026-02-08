'use strict';

var jobRunner = require('@apollo-deploy/job-runner');

// src/BullMQAdapter.ts
var BullMQAdapter = class {
  /**
   * Create a new BullMQAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config) {
    /** Adapter name (must equal ExecutionStrategy) */
    this.name = "queue";
    /** BullMQ queues by name */
    this.queues = /* @__PURE__ */ new Map();
    /** BullMQ workers by queue name */
    this.workers = /* @__PURE__ */ new Map();
    /** Registered worker metadata */
    this.workerMetadata = /* @__PURE__ */ new Map();
    /** Pending executions waiting for dispatch (for sync execution mode) */
    this.pendingExecutions = /* @__PURE__ */ new Map();
    /** Whether the adapter is accepting new jobs */
    this.accepting = true;
    /** Whether the adapter has been initialized */
    this.initialized = false;
    /** Active execution count */
    this.activeExecutions = 0;
    this.config = {
      ...config,
      defaultQueueName: config.defaultQueueName ?? "default",
      prefix: config.prefix ?? "job-runner",
      defaultConcurrency: config.defaultConcurrency ?? 5
    };
  }
  /**
   * Initialize the adapter.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config) {
    this._adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware;
    this.bullmq = await import('bullmq');
    this.initialized = true;
    this.accepting = true;
    this.logger?.debug({ adapter: this.name }, "BullMQAdapter initialized");
  }
  /**
   * Graceful shutdown.
   * Closes all queues and workers.
   */
  async shutdown() {
    this.accepting = false;
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        "Waiting for active executions to complete"
      );
      await this.whenIdle();
    }
    const workerClosePromises = Array.from(this.workers.values()).map(
      (worker) => worker.close()
    );
    await Promise.all(workerClosePromises);
    const queueClosePromises = Array.from(this.queues.values()).map(
      (queue) => queue.close()
    );
    await Promise.all(queueClosePromises);
    this.workers.clear();
    this.queues.clear();
    this.workerMetadata.clear();
    this.pendingExecutions.clear();
    this.initialized = false;
    this.logger?.debug({ adapter: this.name }, "BullMQAdapter shutdown complete");
  }
  /**
   * Stop accepting new jobs.
   */
  stopAccepting() {
    this.accepting = false;
  }
  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount() {
    return this.activeExecutions;
  }
  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle() {
    if (this.activeExecutions === 0) {
      return Promise.resolve();
    }
    if (!this.idlePromise) {
      this.idlePromise = new Promise((resolve) => {
        this.idleResolve = resolve;
      });
    }
    return this.idlePromise;
  }
  /**
   * Register a worker with this adapter.
   *
   * @param metadata - Worker metadata
   */
  async register(metadata) {
    this.workerMetadata.set(metadata.name, metadata);
    const queueName = metadata.config.queue?.queueName ?? this.config.defaultQueueName;
    await this.ensureQueueAndWorker(queueName, metadata);
    this.logger?.debug(
      { adapter: this.name, worker: metadata.name, queue: queueName },
      "Worker registered with BullMQAdapter"
    );
  }
  /**
   * Dispatch a job for execution.
   *
   * Returns immediately with jobId and status 'queued'.
   * The actual execution happens asynchronously via the BullMQ worker.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param execute - Middleware-wrapped execution function
   * @param options - Execution options
   * @returns Execution result with jobId and status 'queued'
   */
  async dispatch(workerName, data, execute, options) {
    if (!this.accepting) {
      throw new Error("BullMQAdapter is not accepting new jobs (shutting down)");
    }
    if (!this.bullmq) {
      throw new Error("BullMQAdapter not initialized");
    }
    const metadata = this.workerMetadata.get(workerName);
    if (!metadata) {
      throw new Error(`Worker not registered: ${workerName}`);
    }
    const queueName = metadata.config.queue?.queueName ?? this.config.defaultQueueName;
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new Error(`Queue not found: ${queueName}`);
    }
    const serializedData = this.serializer?.serialize(data) ?? data;
    const traceContext = options?.trace ?? jobRunner.generateTraceContext();
    const jobData = {
      payload: serializedData,
      workerName,
      _trace: traceContext,
      _options: options
    };
    const jobOptions = this.buildJobOptions(metadata, options);
    const jobId = options?.idempotencyKey ?? options?.jobId ?? void 0;
    const executionId = jobId ?? `${workerName}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.pendingExecutions.set(executionId, {
      resolve: () => {
      },
      reject: () => {
      },
      execute
    });
    const job = await queue.add(workerName, jobData, {
      ...jobOptions,
      jobId
    });
    this.logger?.debug(
      { adapter: this.name, worker: workerName, jobId: job.id, queue: queueName },
      "Job queued"
    );
    return {
      jobId: job.id,
      status: "queued"
    };
  }
  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature) {
    switch (feature) {
      case "retry":
        return true;
      case "idempotency":
        return true;
      case "progress":
        return true;
      case "delay":
        return true;
      case "priority":
        return true;
      case "scheduling":
        return false;
      // Use CronAdapter for scheduling
      case "events":
        return false;
      // Use EventAdapter for events
      default:
        return false;
    }
  }
  // ============================================================================
  // Private Methods
  // ============================================================================
  /**
   * Ensure a queue and worker exist for the given queue name.
   */
  async ensureQueueAndWorker(queueName, metadata) {
    if (!this.bullmq) {
      throw new Error("BullMQAdapter not initialized");
    }
    if (!this.queues.has(queueName)) {
      const queue = new this.bullmq.Queue(queueName, {
        connection: this.config.connection,
        prefix: this.config.prefix
      });
      this.queues.set(queueName, queue);
    }
    if (!this.workers.has(queueName)) {
      const concurrency = metadata.config.queue?.concurrency ?? this.config.defaultConcurrency;
      const worker = new this.bullmq.Worker(
        queueName,
        async (job) => this.processJob(job),
        {
          connection: this.config.connection,
          prefix: this.config.prefix,
          concurrency
        }
      );
      worker.on("failed", (job, error) => {
        this.logger?.error(
          { jobId: job?.id, workerName: job?.name, error: error.message },
          "Job failed"
        );
      });
      worker.on("error", (error) => {
        this.logger?.error({ error: error.message }, "Worker error");
      });
      this.workers.set(queueName, worker);
    }
  }
  /**
   * Process a job from the queue.
   * This is called by the BullMQ worker when a job is ready to be processed.
   * 
   * Trace context propagation:
   * - The _trace field in job.data contains the trace context from the dispatcher
   * - This trace context is preserved across process boundaries via Redis
   * - When processing, we extract and use this trace context for distributed tracing
   *
   * Cross-process execution:
   * - If the job was dispatched by this process, we use the stored execute function
   * - If the job was dispatched by another process, we reconstruct the execution
   *   using the middleware pipeline and worker factory
   */
  async processJob(job) {
    const { payload, workerName, _trace } = job.data;
    const traceContext = _trace ?? jobRunner.generateTraceContext();
    this.activeExecutions++;
    try {
      const deserializedData = this.serializer?.deserialize(payload) ?? payload;
      const executionId = job.opts.jobId ?? `${workerName}-${job.id}`;
      const pending = this.pendingExecutions.get(executionId);
      if (pending) {
        this.pendingExecutions.delete(executionId);
        this.logger?.debug(
          {
            jobId: job.id,
            workerName,
            traceId: traceContext.traceId,
            spanId: traceContext.spanId
          },
          "Processing job with trace context (same process)"
        );
        const result2 = await pending.execute();
        return result2.result;
      }
      this.logger?.debug(
        {
          jobId: job.id,
          workerName,
          traceId: traceContext.traceId,
          spanId: traceContext.spanId
        },
        "Processing job with trace context (cross-process)"
      );
      const metadata = this.workerMetadata.get(workerName);
      if (!metadata) {
        throw new Error(`Worker not registered: ${workerName}`);
      }
      if (!this.factory || !this.middlewarePipeline) {
        throw new Error("BullMQAdapter not properly initialized");
      }
      const result = await jobRunner.executePipeline({
        metadata,
        data: deserializedData,
        strategy: "queue",
        adapter: this,
        middleware: this.middlewarePipeline,
        factory: this.factory,
        logger: this.logger,
        trace: traceContext,
        attemptNumber: job.attemptsMade + 1,
        updateProgress: async (progress) => {
          await job.updateProgress(progress);
        }
      });
      return result.result;
    } catch (error) {
      if (jobRunner.isRetrySignal(error)) {
        const retrySignal = error;
        const delay = retrySignal.delay ?? 1e3;
        this.logger?.debug(
          { jobId: job.id, delay, reason: retrySignal.reason },
          "RetrySignal received, moving to delayed"
        );
        await job.moveToDelayed(Date.now() + delay, job.token);
        return;
      }
      throw error;
    } finally {
      this.activeExecutions--;
      this.checkIdle();
    }
  }
  /**
   * Build BullMQ job options from worker config and execution options.
   */
  buildJobOptions(metadata, options) {
    const workerConfig = metadata.config.queue;
    const defaultOptions = this.config.defaultJobOptions;
    const jobOptions = {};
    jobOptions.attempts = options?.attempts ?? workerConfig?.attempts ?? defaultOptions?.attempts ?? 3;
    const backoff = workerConfig?.backoff ?? defaultOptions?.backoff;
    if (backoff) {
      jobOptions.backoff = {
        type: backoff.type,
        delay: backoff.delay
      };
    }
    if (options?.delay) {
      jobOptions.delay = options.delay;
    }
    if (options?.priority !== void 0) {
      jobOptions.priority = options.priority;
    }
    jobOptions.removeOnComplete = defaultOptions?.removeOnComplete ?? true;
    jobOptions.removeOnFail = defaultOptions?.removeOnFail ?? false;
    return jobOptions;
  }
  /**
   * Check if adapter is idle and resolve idle promise.
   */
  checkIdle() {
    if (this.activeExecutions === 0 && this.idleResolve) {
      this.idleResolve();
      this.idlePromise = void 0;
      this.idleResolve = void 0;
    }
  }
  // ============================================================================
  // Getters for testing
  // ============================================================================
  /**
   * Get the current configuration.
   */
  getConfig() {
    return { ...this.config };
  }
  /**
   * Check if adapter is initialized.
   */
  isInitialized() {
    return this.initialized;
  }
  /**
   * Check if adapter is accepting new jobs.
   */
  isAccepting() {
    return this.accepting;
  }
  /**
   * Get the number of registered queues.
   */
  getQueueCount() {
    return this.queues.size;
  }
  /**
   * Get the number of registered workers.
   */
  getWorkerCount() {
    return this.workers.size;
  }
  /**
   * Get a queue by name.
   */
  getQueue(name) {
    return this.queues.get(name);
  }
  /**
   * Get a worker by queue name.
   */
  getWorker(queueName) {
    return this.workers.get(queueName);
  }
  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig() {
    return this._adapterConfig;
  }
  /**
   * Get the trace context from a job by ID (for testing).
   * 
   * @param queueName - Queue name
   * @param jobId - Job ID
   * @returns Trace context if found, undefined otherwise
   * @internal
   */
  async getJobTraceContext(queueName, jobId) {
    const queue = this.queues.get(queueName);
    if (!queue) return void 0;
    const job = await queue.getJob(jobId);
    if (!job) return void 0;
    return job.data._trace;
  }
};
function createBullMQAdapter(config) {
  return new BullMQAdapter(config);
}

exports.BullMQAdapter = BullMQAdapter;
exports.createBullMQAdapter = createBullMQAdapter;
//# sourceMappingURL=index.cjs.map
//# sourceMappingURL=index.cjs.map