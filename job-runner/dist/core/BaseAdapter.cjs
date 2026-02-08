'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/core/BaseAdapter.ts
var BaseAdapter = class {
  constructor() {
    /** Adapter configuration from JobRunner */
    __publicField(this, "adapterConfig");
    /** Logger instance */
    __publicField(this, "logger");
    /** Serializer for data transport */
    __publicField(this, "serializer");
    /** Worker factory for instantiation */
    __publicField(this, "factory");
    /** Middleware pipeline */
    __publicField(this, "middlewarePipeline");
    /** Whether the adapter has been initialized */
    __publicField(this, "_initialized", false);
    /** Whether the adapter is accepting new jobs */
    __publicField(this, "_accepting", true);
    /** Current number of active executions */
    __publicField(this, "_activeExecutions", 0);
    /** Promise that resolves when adapter becomes idle */
    __publicField(this, "_idlePromise");
    __publicField(this, "_idleResolve");
  }
  /**
   * Initialize the adapter.
   * Stores shared dependencies and calls onInitialize for custom setup.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config) {
    this.adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware;
    await this.onInitialize();
    this._initialized = true;
    this._accepting = true;
    this.logger?.debug({ adapter: this.name }, `${this.name} initialized`);
  }
  /**
   * Graceful shutdown.
   * Waits for active executions and calls onShutdown for custom cleanup.
   */
  async shutdown() {
    this._accepting = false;
    if (this._activeExecutions > 0) {
      this.logger?.debug(
        { adapter: this.name, activeExecutions: this._activeExecutions },
        "Waiting for active executions to complete"
      );
      await this.whenIdle();
    }
    await this.onShutdown();
    this._initialized = false;
    this.logger?.debug({ adapter: this.name }, `${this.name} shutdown complete`);
  }
  /**
   * Stop accepting new jobs.
   */
  stopAccepting() {
    this._accepting = false;
  }
  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount() {
    return this._activeExecutions;
  }
  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle() {
    if (this._activeExecutions === 0) {
      return Promise.resolve();
    }
    if (!this._idlePromise) {
      this._idlePromise = new Promise((resolve) => {
        this._idleResolve = resolve;
      });
    }
    return this._idlePromise;
  }
  /**
   * Check if adapter is initialized.
   */
  isInitialized() {
    return this._initialized;
  }
  /**
   * Check if adapter is accepting new jobs.
   */
  isAccepting() {
    return this._accepting;
  }
  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig() {
    return this.adapterConfig;
  }
  // ============================================================================
  // Protected Methods (for subclass use)
  // ============================================================================
  /**
   * Custom initialization logic.
   * Override in subclasses for adapter-specific setup.
   */
  async onInitialize() {
  }
  /**
   * Custom shutdown logic.
   * Override in subclasses for adapter-specific cleanup.
   */
  async onShutdown() {
  }
  /**
   * Execute a function with active execution tracking.
   * Automatically increments/decrements the active execution count
   * and handles idle promise resolution.
   *
   * @param fn - Function to execute
   * @returns Result of the function
   */
  async withExecution(fn) {
    this._activeExecutions++;
    try {
      return await fn();
    } finally {
      this._activeExecutions--;
      this.checkIdle();
    }
  }
  /**
   * Check if adapter is idle and resolve idle promise.
   */
  checkIdle() {
    if (this._activeExecutions === 0 && this._idleResolve) {
      this._idleResolve();
      this._idlePromise = void 0;
      this._idleResolve = void 0;
    }
  }
  /**
   * Assert that the adapter is initialized.
   * @throws Error if not initialized
   */
  assertInitialized() {
    if (!this._initialized) {
      throw new Error(`${this.name} not initialized`);
    }
  }
  /**
   * Assert that the adapter is accepting new jobs.
   * @throws Error if not accepting
   */
  assertAccepting() {
    if (!this._accepting) {
      throw new Error(`${this.name} is not accepting new jobs (shutting down)`);
    }
  }
  /**
   * Sleep for a specified duration.
   * Zero-dependency implementation using Promise + setTimeout.
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
};

exports.BaseAdapter = BaseAdapter;
//# sourceMappingURL=BaseAdapter.cjs.map
//# sourceMappingURL=BaseAdapter.cjs.map