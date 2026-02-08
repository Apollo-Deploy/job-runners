/**
 * BullMQAdapter - Redis-backed queue execution adapter
 *
 * Implements the ExecutionAdapter interface for queue-based job execution.
 * Uses BullMQ for reliable job queuing with Redis persistence.
 *
 * Features:
 * - Async dispatch (returns jobId immediately)
 * - Configurable retry with backoff
 * - Progress tracking
 * - Delayed jobs
 * - Priority queues
 * - Idempotency via job IDs
 *
 * @packageDocumentation
 */

import type { Queue, Worker, Job, ConnectionOptions, JobsOptions } from 'bullmq';
import type { Redis } from 'ioredis';
import type {
  ExecutionAdapter,
  AdapterConfig,
  AdapterFeature,
  WorkerMetadata,
  ExecutionOptions,
  ExecutionResult,
  Logger,
  Serializer,
  TraceContext,
  WorkerFactory,
  MiddlewarePipelineType,
} from '@apollo-deploy/job-runner';
import {
  isRetrySignal,
  RetrySignal,
  generateTraceContext,
  executePipeline,
} from '@apollo-deploy/job-runner';

/**
 * Configuration options for BullMQAdapter.
 */
export interface BullMQAdapterConfig {
  /** Redis connection (ioredis instance or connection options) */
  connection: Redis | ConnectionOptions;

  /** Default queue name (default: 'default') */
  defaultQueueName?: string;

  /** Queue prefix (default: 'job-runner') */
  prefix?: string;

  /** Default job options */
  defaultJobOptions?: {
    /** Maximum retry attempts (default: 3) */
    attempts?: number;
    /** Backoff configuration */
    backoff?: {
      type: 'fixed' | 'exponential';
      delay: number;
    };
    /** Remove completed jobs (default: true) */
    removeOnComplete?: boolean | number;
    /** Remove failed jobs (default: false) */
    removeOnFail?: boolean | number;
  };

  /** Default worker concurrency per queue (default: 5) */
  defaultConcurrency?: number;
}

/**
 * Internal job data structure stored in Redis.
 * 
 * This structure is serialized to Redis and must survive cross-process transport.
 * The _trace field is critical for distributed tracing propagation.
 */
interface JobData {
  /** Serialized worker input data */
  payload: unknown;
  /** Worker name */
  workerName: string;
  /** Trace context for distributed tracing (propagated across process boundaries) */
  _trace?: TraceContext;
  /** Execution options */
  _options?: ExecutionOptions;
}

/**
 * Pending execution waiting for result.
 */
interface PendingExecution<TResult = unknown> {
  resolve: (result: ExecutionResult<TResult>) => void;
  reject: (error: Error) => void;
  execute: () => Promise<ExecutionResult<TResult>>;
}

/**
 * BullMQAdapter - Redis-backed queue execution.
 *
 * @example
 * ```typescript
 * import { BullMQAdapter } from '@apollo-deploy/job-runner-bullmq';
 * import Redis from 'ioredis';
 *
 * const connection = new Redis({ host: 'localhost', port: 6379 });
 * const adapter = new BullMQAdapter({ connection });
 *
 * await adapter.initialize(config);
 *
 * // Dispatch returns immediately with jobId
 * const result = await adapter.dispatch(
 *   'email-send',
 *   { to: 'user@example.com' },
 *   async () => ({ status: 'completed', result: { sent: true } })
 * );
 *
 * console.log(result.jobId); // 'job-123'
 * console.log(result.status); // 'queued'
 * ```
 */
export class BullMQAdapter implements ExecutionAdapter {
  /** Adapter name (must equal ExecutionStrategy) */
  readonly name = 'queue' as const;

  /** Adapter configuration */
  private config: Required<
    Pick<BullMQAdapterConfig, 'defaultQueueName' | 'prefix' | 'defaultConcurrency'>
  > &
    BullMQAdapterConfig;

  /** Adapter dependencies from JobRunner */
  private _adapterConfig?: AdapterConfig;

  /** Logger instance */
  private logger?: Logger;

  /** Serializer for data transport */
  private serializer?: Serializer;

  /** BullMQ queues by name */
  private readonly queues = new Map<string, Queue>();

  /** BullMQ workers by queue name */
  private readonly workers = new Map<string, Worker>();

  /** Registered worker metadata */
  private readonly workerMetadata = new Map<string, WorkerMetadata>();

  /** Pending executions waiting for dispatch (for sync execution mode) */
  private readonly pendingExecutions = new Map<string, PendingExecution>();

  /** Whether the adapter is accepting new jobs */
  private accepting = true;

  /** Whether the adapter has been initialized */
  private initialized = false;

  /** Active execution count */
  private activeExecutions = 0;

  /** Promise that resolves when adapter becomes idle */
  private idlePromise?: Promise<void>;
  private idleResolve?: () => void;

  /** Worker factory for instantiation */
  private factory?: WorkerFactory;

  /** Middleware pipeline */
  private middlewarePipeline?: MiddlewarePipelineType;

  /** BullMQ module (dynamically imported) */
  private bullmq?: typeof import('bullmq');

  /**
   * Create a new BullMQAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config: BullMQAdapterConfig) {
    this.config = {
      ...config,
      defaultQueueName: config.defaultQueueName ?? 'default',
      prefix: config.prefix ?? 'job-runner',
      defaultConcurrency: config.defaultConcurrency ?? 5,
    };
  }

  /**
   * Initialize the adapter.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config: AdapterConfig): Promise<void> {
    this._adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware as MiddlewarePipelineType;

    // Dynamically import BullMQ to avoid hard dependency
    this.bullmq = await import('bullmq');

    this.initialized = true;
    this.accepting = true;

    this.logger?.debug({ adapter: this.name }, 'BullMQAdapter initialized');
  }

  /**
   * Graceful shutdown.
   * Closes all queues and workers.
   */
  async shutdown(): Promise<void> {
    this.accepting = false;

    // Wait for active executions to complete
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        'Waiting for active executions to complete'
      );
      await this.whenIdle();
    }

    // Close all workers first (stop processing)
    const workerClosePromises = Array.from(this.workers.values()).map((worker) =>
      worker.close()
    );
    await Promise.all(workerClosePromises);

    // Close all queues
    const queueClosePromises = Array.from(this.queues.values()).map((queue) =>
      queue.close()
    );
    await Promise.all(queueClosePromises);

    // Clear maps
    this.workers.clear();
    this.queues.clear();
    this.workerMetadata.clear();
    this.pendingExecutions.clear();
    this.initialized = false;

    this.logger?.debug({ adapter: this.name }, 'BullMQAdapter shutdown complete');
  }

  /**
   * Stop accepting new jobs.
   */
  stopAccepting(): void {
    this.accepting = false;
  }

  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount(): number {
    return this.activeExecutions;
  }

  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle(): Promise<void> {
    if (this.activeExecutions === 0) {
      return Promise.resolve();
    }

    if (!this.idlePromise) {
      this.idlePromise = new Promise<void>((resolve) => {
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
  async register(metadata: WorkerMetadata): Promise<void> {
    this.workerMetadata.set(metadata.name, metadata);

    // Determine queue name from worker config
    const queueName = metadata.config.queue?.queueName ?? this.config.defaultQueueName;

    // Ensure queue and worker exist for this queue
    await this.ensureQueueAndWorker(queueName, metadata);

    this.logger?.debug(
      { adapter: this.name, worker: metadata.name, queue: queueName },
      'Worker registered with BullMQAdapter'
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
  async dispatch<TResult>(
    workerName: string,
    data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    // Check if accepting new jobs
    if (!this.accepting) {
      throw new Error('BullMQAdapter is not accepting new jobs (shutting down)');
    }

    if (!this.bullmq) {
      throw new Error('BullMQAdapter not initialized');
    }

    // Get worker metadata
    const metadata = this.workerMetadata.get(workerName);
    if (!metadata) {
      throw new Error(`Worker not registered: ${workerName}`);
    }

    // Determine queue name
    const queueName = metadata.config.queue?.queueName ?? this.config.defaultQueueName;
    const queue = this.queues.get(queueName);

    if (!queue) {
      throw new Error(`Queue not found: ${queueName}`);
    }

    // Serialize the data
    const serializedData = this.serializer?.serialize(data) ?? data;

    // Ensure trace context is available for propagation
    // If not provided in options, generate a new one
    const traceContext = options?.trace ?? generateTraceContext();

    // Build job data with trace context for cross-process propagation
    const jobData: JobData = {
      payload: serializedData,
      workerName,
      _trace: traceContext,
      _options: options,
    };

    // Build job options
    const jobOptions = this.buildJobOptions(metadata, options);

    // Generate job ID (use idempotencyKey or custom jobId if provided)
    const jobId = options?.idempotencyKey ?? options?.jobId ?? undefined;

    // Store the execute function for the worker processor
    // This is a key design decision: we store the execute function
    // so the BullMQ worker can call it when processing the job
    const executionId = jobId ?? `${workerName}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.pendingExecutions.set(executionId, {
      resolve: () => {},
      reject: () => {},
      execute: execute as () => Promise<ExecutionResult>,
    });

    // Add job to queue
    const job = await queue.add(workerName, jobData, {
      ...jobOptions,
      jobId,
    });

    this.logger?.debug(
      { adapter: this.name, worker: workerName, jobId: job.id, queue: queueName },
      'Job queued'
    );

    // Return immediately with queued status
    return {
      jobId: job.id,
      status: 'queued',
    } as ExecutionResult<TResult>;
  }

  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature: AdapterFeature): boolean {
    switch (feature) {
      case 'retry':
        return true;
      case 'idempotency':
        return true;
      case 'progress':
        return true;
      case 'delay':
        return true;
      case 'priority':
        return true;
      case 'scheduling':
        return false; // Use CronAdapter for scheduling
      case 'events':
        return false; // Use EventAdapter for events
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
  private async ensureQueueAndWorker(
    queueName: string,
    metadata: WorkerMetadata
  ): Promise<void> {
    if (!this.bullmq) {
      throw new Error('BullMQAdapter not initialized');
    }

    // Create queue if it doesn't exist
    if (!this.queues.has(queueName)) {
      const queue = new this.bullmq.Queue(queueName, {
        connection: this.config.connection as ConnectionOptions,
        prefix: this.config.prefix,
      });
      this.queues.set(queueName, queue);
    }

    // Create worker if it doesn't exist
    if (!this.workers.has(queueName)) {
      const concurrency =
        metadata.config.queue?.concurrency ?? this.config.defaultConcurrency;

      const worker = new this.bullmq.Worker(
        queueName,
        async (job: Job<JobData>) => this.processJob(job),
        {
          connection: this.config.connection as ConnectionOptions,
          prefix: this.config.prefix,
          concurrency,
        }
      );

      worker.on('failed', (job: Job | undefined, error: Error) => {
        this.logger?.error(
          { jobId: job?.id, workerName: job?.name, error: error.message },
          'Job failed'
        );
      });

      worker.on('error', (error: Error) => {
        this.logger?.error({ error: error.message }, 'Worker error');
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
  private async processJob(job: Job<JobData>): Promise<unknown> {
    const { payload, workerName, _trace } = job.data;
    
    // Extract trace context from job data for distributed tracing
    // This enables correlation of job execution with the original request
    const traceContext = _trace ?? generateTraceContext();

    this.activeExecutions++;

    try {
      // Deserialize the data
      const deserializedData = this.serializer?.deserialize(payload) ?? payload;

      // Get the pending execution (if dispatch was called in this process)
      const executionId = job.opts.jobId ?? `${workerName}-${job.id}`;
      const pending = this.pendingExecutions.get(executionId);

      if (pending) {
        // Execute using the stored execute function
        // The trace context is already embedded in the middleware context
        this.pendingExecutions.delete(executionId);
        
        this.logger?.debug(
          { 
            jobId: job.id, 
            workerName, 
            traceId: traceContext.traceId,
            spanId: traceContext.spanId,
          },
          'Processing job with trace context (same process)'
        );
        
        const result = await pending.execute();
        return result.result;
      }

      // Cross-process execution: reconstruct and execute through pipeline
      // This happens when the job was queued by a different process
      this.logger?.debug(
        { 
          jobId: job.id, 
          workerName, 
          traceId: traceContext.traceId,
          spanId: traceContext.spanId,
        },
        'Processing job with trace context (cross-process)'
      );

      // Get worker metadata
      const metadata = this.workerMetadata.get(workerName);
      if (!metadata) {
        throw new Error(`Worker not registered: ${workerName}`);
      }

      // Ensure we have the required dependencies
      if (!this.factory || !this.middlewarePipeline) {
        throw new Error('BullMQAdapter not properly initialized');
      }

      // Execute through the unified pipeline
      const result = await executePipeline({
        metadata,
        data: deserializedData,
        strategy: 'queue',
        adapter: this,
        middleware: this.middlewarePipeline,
        factory: this.factory,
        logger: this.logger,
        trace: traceContext,
        attemptNumber: job.attemptsMade + 1,
        updateProgress: async (progress: number) => {
          await job.updateProgress(progress);
        },
      });

      return result.result;
    } catch (error) {
      // Handle RetrySignal
      if (isRetrySignal(error)) {
        const retrySignal = error as RetrySignal;
        const delay = retrySignal.delay ?? 1000;

        this.logger?.debug(
          { jobId: job.id, delay, reason: retrySignal.reason },
          'RetrySignal received, moving to delayed'
        );

        // Move job to delayed state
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
  private buildJobOptions(
    metadata: WorkerMetadata,
    options?: ExecutionOptions
  ): JobsOptions {
    const workerConfig = metadata.config.queue;
    const defaultOptions = this.config.defaultJobOptions;

    const jobOptions: JobsOptions = {};

    // Attempts (priority: options > worker config > default config > 3)
    jobOptions.attempts =
      options?.attempts ??
      workerConfig?.attempts ??
      defaultOptions?.attempts ??
      3;

    // Backoff
    const backoff = workerConfig?.backoff ?? defaultOptions?.backoff;
    if (backoff) {
      jobOptions.backoff = {
        type: backoff.type,
        delay: backoff.delay,
      };
    }

    // Delay
    if (options?.delay) {
      jobOptions.delay = options.delay;
    }

    // Priority (BullMQ uses lower number = higher priority)
    if (options?.priority !== undefined) {
      jobOptions.priority = options.priority;
    }

    // Remove on complete/fail
    jobOptions.removeOnComplete = defaultOptions?.removeOnComplete ?? true;
    jobOptions.removeOnFail = defaultOptions?.removeOnFail ?? false;

    return jobOptions;
  }

  /**
   * Check if adapter is idle and resolve idle promise.
   */
  private checkIdle(): void {
    if (this.activeExecutions === 0 && this.idleResolve) {
      this.idleResolve();
      this.idlePromise = undefined;
      this.idleResolve = undefined;
    }
  }

  // ============================================================================
  // Getters for testing
  // ============================================================================

  /**
   * Get the current configuration.
   */
  getConfig(): BullMQAdapterConfig {
    return { ...this.config };
  }

  /**
   * Check if adapter is initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Check if adapter is accepting new jobs.
   */
  isAccepting(): boolean {
    return this.accepting;
  }

  /**
   * Get the number of registered queues.
   */
  getQueueCount(): number {
    return this.queues.size;
  }

  /**
   * Get the number of registered workers.
   */
  getWorkerCount(): number {
    return this.workers.size;
  }

  /**
   * Get a queue by name.
   */
  getQueue(name: string): Queue | undefined {
    return this.queues.get(name);
  }

  /**
   * Get a worker by queue name.
   */
  getWorker(queueName: string): Worker | undefined {
    return this.workers.get(queueName);
  }

  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig(): AdapterConfig | undefined {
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
  async getJobTraceContext(queueName: string, jobId: string): Promise<TraceContext | undefined> {
    const queue = this.queues.get(queueName);
    if (!queue) return undefined;

    const job = await queue.getJob(jobId);
    if (!job) return undefined;

    return (job.data as JobData)._trace;
  }
}

/**
 * Create a new BullMQAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New BullMQAdapter instance
 */
export function createBullMQAdapter(config: BullMQAdapterConfig): BullMQAdapter {
  return new BullMQAdapter(config);
}
