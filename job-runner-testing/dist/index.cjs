'use strict';

var jobRunner = require('@apollo-deploy/job-runner');

// src/TestRunner.ts
var noopLogger = {
  debug: () => {
  },
  info: () => {
  },
  warn: () => {
  },
  error: () => {
  }
};
var TestRunner = class {
  /**
   * Create a new TestRunner.
   *
   * @param config - TestRunner configuration
   */
  constructor(config = {}) {
    /** Execution history */
    this.history = [];
    this.config = config;
    this.logger = this.config.logger ?? noopLogger;
    this.adapter = new jobRunner.MemoryAdapter({
      concurrency: Infinity,
      // No concurrency limits in tests
      defaultAttempts: 1,
      // Single attempt by default in tests
      defaultRetryDelay: 0,
      // No delay in tests
      idempotencyTTL: 6e4
      // 1 minute TTL for tests
    });
    this.runner = new jobRunner.JobRunner({
      workers: config.workers,
      factory: config.factory,
      middleware: config.middleware ?? [],
      logger: this.logger,
      defaultStrategy: "memory"
      // Force memory strategy
    });
    this.runner.use(this.adapter);
  }
  // ============================================================================
  // Lifecycle
  // ============================================================================
  /**
   * Initialize the TestRunner.
   * Must be called before executing jobs.
   */
  async initialize() {
    await this.runner.initialize();
    this.logger.debug("TestRunner initialized");
  }
  /**
   * Shutdown the TestRunner.
   * Should be called after tests complete.
   */
  async shutdown() {
    await this.runner.shutdown({ timeout: 5e3 });
    this.logger.debug("TestRunner shutdown complete");
  }
  /**
   * Check if the TestRunner is initialized.
   */
  isInitialized() {
    return this.runner.isInitialized();
  }
  // ============================================================================
  // Execution
  // ============================================================================
  /**
   * Execute a job.
   *
   * This method returns immediately after dispatching the job.
   * For MemoryAdapter, this is effectively synchronous.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options with optional context overrides
   * @returns Execution result
   */
  async execute(workerName, data, options) {
    const startedAt = /* @__PURE__ */ new Date();
    const startTime = Date.now();
    const execOptions = {
      ...options,
      strategy: "memory"
      // Force memory strategy
    };
    if (options?.contextOverrides?.trace) {
      execOptions.trace = options.contextOverrides.trace;
    }
    const trace = execOptions.trace ?? jobRunner.generateTraceContext();
    const contextSnapshot = {
      executionId: options?.contextOverrides?.executionId ?? "pending",
      workerName,
      attemptNumber: options?.contextOverrides?.attemptNumber ?? 1,
      timestamp: options?.contextOverrides?.timestamp ?? startedAt,
      strategy: "memory",
      trace,
      metadata: options?.contextOverrides?.metadata ?? {}
    };
    try {
      const result = await this.runner.execute(workerName, data, execOptions);
      const endedAt = /* @__PURE__ */ new Date();
      const duration = Date.now() - startTime;
      this.history.push({
        workerName,
        data,
        result,
        status: "completed",
        context: contextSnapshot,
        startedAt,
        endedAt,
        duration
      });
      return result;
    } catch (error) {
      const endedAt = /* @__PURE__ */ new Date();
      const duration = Date.now() - startTime;
      this.history.push({
        workerName,
        data,
        error,
        status: "failed",
        context: contextSnapshot,
        startedAt,
        endedAt,
        duration
      });
      throw error;
    }
  }
  /**
   * Execute a job and wait for completion.
   *
   * This is the same as execute() for MemoryAdapter since it's synchronous,
   * but provides a clearer API for tests.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options with optional context overrides
   * @returns Execution result
   */
  async executeAndWait(workerName, data, options) {
    return this.execute(workerName, data, options);
  }
  // ============================================================================
  // History
  // ============================================================================
  /**
   * Get the execution history.
   *
   * @returns Array of execution history entries
   */
  getExecutionHistory() {
    return [...this.history];
  }
  /**
   * Get execution history for a specific worker.
   *
   * @param workerName - Worker name to filter by
   * @returns Filtered execution history
   */
  getExecutionHistoryFor(workerName) {
    return this.history.filter((entry) => entry.workerName === workerName);
  }
  /**
   * Get the last execution history entry.
   *
   * @returns Last execution entry or undefined
   */
  getLastExecution() {
    return this.history[this.history.length - 1];
  }
  /**
   * Clear the execution history.
   */
  clearExecutionHistory() {
    this.history.length = 0;
  }
  // ============================================================================
  // Introspection
  // ============================================================================
  /**
   * Get all registered workers.
   *
   * @returns Array of worker metadata
   */
  getWorkers() {
    return this.runner.getWorkers();
  }
  /**
   * Get the underlying JobRunner instance.
   * Use with caution - primarily for advanced testing scenarios.
   *
   * @returns JobRunner instance
   */
  getJobRunner() {
    return this.runner;
  }
  /**
   * Get the MemoryAdapter instance.
   * Use with caution - primarily for advanced testing scenarios.
   *
   * @returns MemoryAdapter instance
   */
  getAdapter() {
    return this.adapter;
  }
  // ============================================================================
  // Utilities
  // ============================================================================
  /**
   * Create a mock ExecutionContext for testing.
   *
   * @param overrides - Fields to override
   * @returns Mock ExecutionContext
   */
  createMockContext(overrides) {
    const trace = overrides?.trace ?? jobRunner.generateTraceContext();
    return jobRunner.createExecutionContext({
      workerName: "test-worker",
      strategy: "memory",
      logger: this.logger,
      trace,
      metadata: overrides?.metadata ?? {},
      executionId: overrides?.executionId,
      attemptNumber: overrides?.attemptNumber,
      timestamp: overrides?.timestamp
    });
  }
};
function createTestRunner(config) {
  return new TestRunner(config);
}

Object.defineProperty(exports, "BaseWorker", {
  enumerable: true,
  get: function () { return jobRunner.BaseWorker; }
});
exports.TestRunner = TestRunner;
exports.createTestRunner = createTestRunner;
//# sourceMappingURL=index.cjs.map
//# sourceMappingURL=index.cjs.map