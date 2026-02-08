'use strict';

var jobRunner = require('@apollo-deploy/job-runner');

// src/CronAdapter.ts
var CronAdapter = class {
  /**
   * Create a new CronAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config = {}) {
    /** Adapter name (must equal ExecutionStrategy) */
    this.name = "cron";
    /** Scheduled workers by name */
    this.scheduledWorkers = /* @__PURE__ */ new Map();
    /** Whether the adapter is accepting new registrations */
    this.accepting = true;
    /** Whether the adapter has been initialized */
    this.initialized = false;
    /** Active execution count */
    this.activeExecutions = 0;
    this.config = {
      defaultTimezone: config.defaultTimezone ?? "UTC",
      defaultPreventOverlap: config.defaultPreventOverlap ?? true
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
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware;
    this.cron = await import('node-cron');
    this.initialized = true;
    this.accepting = true;
    this.logger?.debug({ adapter: this.name }, "CronAdapter initialized");
  }
  /**
   * Graceful shutdown.
   * Stops all scheduled tasks and waits for active executions.
   */
  async shutdown() {
    this.accepting = false;
    for (const [workerName, scheduled] of this.scheduledWorkers) {
      this.logger?.debug(
        { adapter: this.name, worker: workerName },
        "Stopping scheduled task"
      );
      scheduled.task.stop();
    }
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        "Waiting for active executions to complete"
      );
      await this.whenIdle();
    }
    this.scheduledWorkers.clear();
    this.initialized = false;
    this.logger?.debug({ adapter: this.name }, "CronAdapter shutdown complete");
  }
  /**
   * Stop accepting new registrations.
   */
  stopAccepting() {
    this.accepting = false;
    for (const scheduled of this.scheduledWorkers.values()) {
      scheduled.task.stop();
    }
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
   * Parses the cron schedule and sets up the scheduled task.
   *
   * @param metadata - Worker metadata
   */
  async register(metadata) {
    if (!this.cron) {
      throw new jobRunner.ConfigurationError("CronAdapter not initialized");
    }
    const cronConfig = metadata.config.cron;
    if (!cronConfig?.schedule) {
      throw new jobRunner.ConfigurationError(
        `Worker "${metadata.name}" is missing required cron.schedule configuration`,
        { workerName: metadata.name }
      );
    }
    if (!this.cron.validate(cronConfig.schedule)) {
      throw new jobRunner.ConfigurationError(
        `Invalid cron expression for worker "${metadata.name}": ${cronConfig.schedule}`,
        { workerName: metadata.name, schedule: cronConfig.schedule }
      );
    }
    const timezone = cronConfig.timezone ?? this.config.defaultTimezone;
    const preventOverlap = cronConfig.preventOverlap ?? this.config.defaultPreventOverlap;
    const task = this.cron.schedule(
      cronConfig.schedule,
      () => this.onScheduledTick(metadata.name),
      {
        scheduled: true,
        timezone
      }
    );
    this.scheduledWorkers.set(metadata.name, {
      metadata,
      task,
      isRunning: false,
      skippedCount: 0
    });
    this.logger?.debug(
      {
        adapter: this.name,
        worker: metadata.name,
        schedule: cronConfig.schedule,
        timezone,
        preventOverlap
      },
      "Worker registered with CronAdapter"
    );
  }
  /**
   * Dispatch a job for execution.
   *
   * IMPORTANT: Manual execution is NOT allowed for cron workers.
   * This method always throws a ConfigurationError.
   *
   * @param workerName - Name of the worker to execute
   * @throws ConfigurationError - Always throws, manual execution not allowed
   */
  async dispatch(workerName, _data, _execute, _options) {
    throw new jobRunner.ConfigurationError(
      `Manual execution is not allowed for cron-scheduled worker "${workerName}". Cron workers run automatically on their configured schedule.`,
      { workerName, adapter: this.name }
    );
  }
  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature) {
    switch (feature) {
      case "scheduling":
        return true;
      case "retry":
        return false;
      // Cron jobs don't retry on failure
      case "idempotency":
        return false;
      // Each scheduled run is unique
      case "progress":
        return false;
      // No progress tracking
      case "delay":
        return false;
      // Scheduling is via cron expression
      case "priority":
        return false;
      // No priority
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
   * Handle a scheduled tick (cron trigger).
   * This is called by node-cron when the schedule fires.
   */
  async onScheduledTick(workerName) {
    const scheduled = this.scheduledWorkers.get(workerName);
    if (!scheduled) {
      this.logger?.warn(
        { adapter: this.name, worker: workerName },
        "Scheduled tick for unknown worker"
      );
      return;
    }
    const preventOverlap = scheduled.metadata.config.cron?.preventOverlap ?? this.config.defaultPreventOverlap;
    if (preventOverlap && scheduled.isRunning) {
      scheduled.skippedCount++;
      this.logger?.debug(
        {
          adapter: this.name,
          worker: workerName,
          skippedCount: scheduled.skippedCount
        },
        "Skipping scheduled execution (previous still running)"
      );
      return;
    }
    await this.executeScheduledWorker(scheduled);
  }
  /**
   * Execute a scheduled worker.
   */
  async executeScheduledWorker(scheduled) {
    const { metadata } = scheduled;
    scheduled.isRunning = true;
    this.activeExecutions++;
    try {
      const trace = jobRunner.generateTraceContext();
      this.logger?.info(
        {
          adapter: this.name,
          worker: metadata.name,
          traceId: trace.traceId
        },
        "Starting scheduled execution"
      );
      if (!this.factory || !this.middlewarePipeline) {
        throw new jobRunner.ConfigurationError("CronAdapter not properly initialized");
      }
      const result = await jobRunner.executePipeline({
        metadata,
        data: void 0,
        // Cron jobs have no input data
        strategy: "cron",
        adapter: this,
        middleware: this.middlewarePipeline,
        factory: this.factory,
        logger: this.logger,
        trace
      });
      this.logger?.info(
        {
          adapter: this.name,
          worker: metadata.name,
          executionId: result.context.executionId,
          status: result.status,
          duration: result.duration
        },
        "Scheduled execution completed"
      );
    } catch (error) {
      this.logger?.error(
        {
          adapter: this.name,
          worker: metadata.name,
          error: error instanceof Error ? error.message : String(error)
        },
        "Scheduled execution failed"
      );
    } finally {
      scheduled.isRunning = false;
      this.activeExecutions--;
      this.checkIdle();
    }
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
   * Check if adapter is accepting new registrations.
   */
  isAccepting() {
    return this.accepting;
  }
  /**
   * Get the number of scheduled workers.
   */
  getScheduledWorkerCount() {
    return this.scheduledWorkers.size;
  }
  /**
   * Get scheduled worker info by name.
   */
  getScheduledWorker(name) {
    const scheduled = this.scheduledWorkers.get(name);
    if (!scheduled) return void 0;
    return {
      isRunning: scheduled.isRunning,
      skippedCount: scheduled.skippedCount
    };
  }
  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig() {
    return this._adapterConfig;
  }
  /**
   * Manually trigger a scheduled worker (for testing only).
   * This bypasses the cron schedule and executes immediately.
   *
   * @internal
   */
  async _triggerForTesting(workerName) {
    await this.onScheduledTick(workerName);
  }
};
function createCronAdapter(config) {
  return new CronAdapter(config);
}

exports.CronAdapter = CronAdapter;
exports.createCronAdapter = createCronAdapter;
//# sourceMappingURL=index.cjs.map
//# sourceMappingURL=index.cjs.map