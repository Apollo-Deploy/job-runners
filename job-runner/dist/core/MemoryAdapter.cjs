'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/errors.ts
var ErrorCodes = {
  RETRY_SIGNAL: "RETRY_SIGNAL"
};
var RetrySignal = class extends Error {
  /**
   * Create a new RetrySignal.
   *
   * @param delay - Suggested delay in milliseconds before retry
   * @param reason - Human-readable reason for the retry
   */
  constructor(delay, reason) {
    super("RETRY");
    this.delay = delay;
    this.reason = reason;
    __publicField(this, "code", ErrorCodes.RETRY_SIGNAL);
    this.name = "RetrySignal";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
};
function isRetrySignal(error) {
  return error instanceof RetrySignal;
}

// src/core/MemoryAdapter.ts
var MemoryAdapter = class {
  /**
   * Create a new MemoryAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config = {}) {
    /** Adapter name (must equal ExecutionStrategy) */
    __publicField(this, "name", "memory");
    /** Adapter configuration */
    __publicField(this, "config");
    /** Adapter dependencies from JobRunner */
    __publicField(this, "_adapterConfig");
    /** Logger instance */
    __publicField(this, "logger");
    /** Registered workers */
    __publicField(this, "workers", /* @__PURE__ */ new Map());
    /** Idempotency cache */
    __publicField(this, "idempotencyCache", /* @__PURE__ */ new Map());
    /** Current number of active executions */
    __publicField(this, "activeExecutions", 0);
    /** Queue of pending executions (for concurrency limiting) */
    __publicField(this, "pendingQueue", []);
    /** Whether the adapter is accepting new jobs */
    __publicField(this, "accepting", true);
    /** Whether the adapter has been initialized */
    __publicField(this, "initialized", false);
    /** Promise that resolves when adapter becomes idle */
    __publicField(this, "idlePromise");
    __publicField(this, "idleResolve");
    this.config = {
      concurrency: config.concurrency ?? Infinity,
      defaultAttempts: config.defaultAttempts ?? 3,
      defaultRetryDelay: config.defaultRetryDelay ?? 1e3,
      idempotencyTTL: config.idempotencyTTL ?? 36e5
      // 1 hour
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
    this.initialized = true;
    this.accepting = true;
    this.logger?.debug({ adapter: this.name }, "MemoryAdapter initialized");
  }
  /**
   * Graceful shutdown.
   * Waits for active executions to complete.
   */
  async shutdown() {
    this.accepting = false;
    if (this.activeExecutions > 0) {
      await this.whenIdle();
    }
    this.idempotencyCache.clear();
    this.workers.clear();
    this.initialized = false;
    this.logger?.debug({ adapter: this.name }, "MemoryAdapter shutdown complete");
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
    this.workers.set(metadata.name, metadata);
    this.logger?.debug(
      { adapter: this.name, worker: metadata.name },
      "Worker registered with MemoryAdapter"
    );
  }
  /**
   * Dispatch a job for execution.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param execute - Middleware-wrapped execution function
   * @param options - Execution options
   * @returns Execution result
   */
  async dispatch(_workerName, _data, execute, options) {
    if (!this.accepting) {
      throw new Error("MemoryAdapter is not accepting new jobs (shutting down)");
    }
    if (options?.idempotencyKey) {
      const cached = this.checkIdempotency(options.idempotencyKey);
      if (cached) {
        this.logger?.debug(
          { idempotencyKey: options.idempotencyKey },
          "Returning cached result (idempotency)"
        );
        return cached;
      }
    }
    const result = await this.executeWithConcurrency(execute, options);
    if (options?.idempotencyKey) {
      this.cacheResult(options.idempotencyKey, result);
    }
    return result;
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
        return false;
      // No progress tracking in memory
      case "delay":
        return true;
      // Supports delay via setTimeout
      case "priority":
        return false;
      // No priority queue
      case "scheduling":
        return false;
      // No scheduling
      case "events":
        return false;
      // No event subscription
      default:
        return false;
    }
  }
  // ============================================================================
  // Private Methods
  // ============================================================================
  /**
   * Execute with concurrency control.
   * Uses a semaphore pattern to limit concurrent executions.
   */
  async executeWithConcurrency(execute, options) {
    const concurrency = this.config.concurrency ?? Infinity;
    if (this.activeExecutions < concurrency) {
      return this.executeWithRetry(execute, options);
    }
    return new Promise((resolve, reject) => {
      this.pendingQueue.push({
        resolve,
        reject,
        execute
      });
    });
  }
  /**
   * Execute with retry handling.
   * Handles RetrySignal by delaying and retrying.
   */
  async executeWithRetry(execute, options) {
    this.activeExecutions++;
    try {
      const maxAttempts = options?.attempts ?? this.config.defaultAttempts ?? 3;
      let lastError;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          if (options?.delay && attempt === 1) {
            await this.sleep(options.delay);
          }
          const result = await execute();
          return result;
        } catch (error) {
          if (isRetrySignal(error)) {
            const delay = error.delay ?? this.config.defaultRetryDelay ?? 1e3;
            this.logger?.debug(
              { attempt, maxAttempts, delay, reason: error.reason },
              "RetrySignal received, retrying after delay"
            );
            if (attempt < maxAttempts) {
              await this.sleep(delay);
              continue;
            }
          }
          lastError = error;
          if (!isRetrySignal(error) || attempt >= maxAttempts) {
            throw error;
          }
        }
      }
      throw lastError ?? new Error("Execution failed after all retry attempts");
    } finally {
      this.activeExecutions--;
      this.processQueue();
      this.checkIdle();
    }
  }
  /**
   * Process the pending queue.
   * Called after an execution completes to start the next queued job.
   */
  processQueue() {
    const concurrency = this.config.concurrency ?? Infinity;
    while (this.pendingQueue.length > 0 && this.activeExecutions < concurrency) {
      const pending = this.pendingQueue.shift();
      if (pending) {
        this.executeWithRetry(pending.execute).then(pending.resolve).catch(pending.reject);
      }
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
  /**
   * Check idempotency cache for a cached result.
   */
  checkIdempotency(key) {
    const entry = this.idempotencyCache.get(key);
    if (!entry) {
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.idempotencyCache.delete(key);
      return null;
    }
    return {
      ...entry.result,
      status: "deduplicated"
    };
  }
  /**
   * Cache a result for idempotency.
   */
  cacheResult(key, result) {
    const ttl = this.config.idempotencyTTL ?? 36e5;
    this.idempotencyCache.set(key, {
      result,
      expiresAt: Date.now() + ttl
    });
    setTimeout(() => {
      this.idempotencyCache.delete(key);
    }, ttl);
  }
  /**
   * Sleep for a specified duration.
   * Zero-dependency implementation using Promise + setTimeout.
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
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
   * Get the number of pending executions in the queue.
   */
  getPendingCount() {
    return this.pendingQueue.length;
  }
  /**
   * Get the idempotency cache size.
   */
  getIdempotencyCacheSize() {
    return this.idempotencyCache.size;
  }
  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig() {
    return this._adapterConfig;
  }
};
function createMemoryAdapter(config) {
  return new MemoryAdapter(config);
}

exports.MemoryAdapter = MemoryAdapter;
exports.createMemoryAdapter = createMemoryAdapter;
//# sourceMappingURL=MemoryAdapter.cjs.map
//# sourceMappingURL=MemoryAdapter.cjs.map