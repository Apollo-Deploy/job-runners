'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/errors.ts
var ErrorCodes = {
  WORKER_NOT_FOUND: "WORKER_NOT_FOUND",
  ADAPTER_NOT_FOUND: "ADAPTER_NOT_FOUND",
  VALIDATION_FAILED: "VALIDATION_FAILED",
  EXECUTION_FAILED: "EXECUTION_FAILED",
  CONFIGURATION_ERROR: "CONFIGURATION_ERROR",
  TIMEOUT: "TIMEOUT"};
var JobRunnerError = class extends Error {
  /**
   * Create a new JobRunnerError.
   *
   * @param message - Human-readable error message
   * @param code - Machine-readable error code
   * @param context - Additional context for debugging
   */
  constructor(message, code, context) {
    super(message);
    this.code = code;
    this.context = context;
    this.name = "JobRunnerError";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
  /**
   * Convert error to a plain object for serialization.
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      context: this.context,
      stack: this.stack
    };
  }
};
var WorkerNotFoundError = class extends JobRunnerError {
  constructor(workerName) {
    super(
      `Worker not found: ${workerName}`,
      ErrorCodes.WORKER_NOT_FOUND,
      { workerName }
    );
    this.name = "WorkerNotFoundError";
  }
};
var AdapterNotFoundError = class extends JobRunnerError {
  constructor(adapterName) {
    super(
      `Adapter not found: ${adapterName}`,
      ErrorCodes.ADAPTER_NOT_FOUND,
      { adapterName }
    );
    this.name = "AdapterNotFoundError";
  }
};
var ValidationError = class extends JobRunnerError {
  /**
   * Create a new ValidationError.
   *
   * @param workerName - Name of the worker that failed validation
   * @param issues - Array of validation issues
   */
  constructor(workerName, issues) {
    const issueMessages = issues.map((e) => e.message).join(", ");
    super(
      `Validation failed for ${workerName}: ${issueMessages}`,
      ErrorCodes.VALIDATION_FAILED,
      { workerName, issues }
    );
    this.issues = issues;
    this.name = "ValidationError";
  }
};
var ExecutionError = class extends JobRunnerError {
  /**
   * Create a new ExecutionError.
   *
   * @param workerName - Name of the worker that failed
   * @param originalError - The original error that was thrown
   * @param executionContext - The execution context at the time of failure
   */
  constructor(workerName, originalError, executionContext) {
    super(
      `Execution failed for ${workerName}: ${originalError.message}`,
      ErrorCodes.EXECUTION_FAILED,
      {
        workerName,
        executionId: executionContext.executionId,
        attemptNumber: executionContext.attemptNumber,
        strategy: executionContext.strategy,
        originalErrorName: originalError.name,
        originalErrorMessage: originalError.message
      }
    );
    this.executionContext = executionContext;
    /**
     * The original error that caused the execution failure.
     * Also available via the standard `cause` property.
     */
    __publicField(this, "originalError");
    this.name = "ExecutionError";
    this.originalError = originalError;
    this.cause = originalError;
    if (originalError.stack) {
      this.stack = `${this.stack}
Caused by: ${originalError.stack}`;
    }
  }
  /**
   * Get the root cause of the error chain.
   */
  getRootCause() {
    let current = this.originalError;
    while (current.cause instanceof Error) {
      current = current.cause;
    }
    return current;
  }
};
var ConfigurationError = class extends JobRunnerError {
  constructor(message, details) {
    super(message, ErrorCodes.CONFIGURATION_ERROR, details);
    this.name = "ConfigurationError";
  }
};
var TimeoutError = class extends JobRunnerError {
  constructor(workerName, timeout) {
    super(
      `Execution timeout for ${workerName} after ${timeout}ms`,
      ErrorCodes.TIMEOUT,
      { workerName, timeout }
    );
    this.name = "TimeoutError";
  }
};

// src/base/BaseWorker.ts
function isWorkerClass(cls) {
  if (typeof cls !== "function") return false;
  const workerClass = cls;
  return workerClass.config !== void 0 && typeof workerClass.config === "object" && typeof workerClass.config.name === "string";
}

// src/core/WorkerFactory.ts
var DefaultWorkerFactory = class {
  /**
   * Create a new DefaultWorkerFactory.
   *
   * @param options - Factory options
   * @param options.services - Services to inject into workers
   */
  constructor(options) {
    /** Cache for singleton worker instances */
    __publicField(this, "instances", /* @__PURE__ */ new Map());
    /** Initialization promises to prevent concurrent onInit calls */
    __publicField(this, "initPromises", /* @__PURE__ */ new Map());
    /** Services to inject into workers */
    __publicField(this, "services");
    this.services = options?.services ?? {};
  }
  /**
   * Create a worker instance from metadata.
   *
   * For singleton workers (default), returns cached instance.
   * For transient workers, creates a new instance each time.
   *
   * @param metadata - Worker metadata
   * @returns Worker instance
   */
  create(metadata) {
    const isSingleton = metadata.config.singleton !== false;
    if (isSingleton) {
      return this.getOrCreateSingleton(metadata);
    }
    return this.createInstance(metadata);
  }
  /**
   * Get or create a singleton worker instance.
   *
   * @param metadata - Worker metadata
   * @returns Cached or new worker instance
   */
  getOrCreateSingleton(metadata) {
    const cached = this.instances.get(metadata.name);
    if (cached) {
      return cached;
    }
    const instance = this.createInstance(metadata);
    this.instances.set(metadata.name, instance);
    return instance;
  }
  /**
   * Create a new worker instance.
   *
   * @param metadata - Worker metadata
   * @returns New worker instance
   */
  createInstance(metadata) {
    const WorkerClass = metadata.workerClass;
    const instance = new WorkerClass();
    if (Object.keys(this.services).length > 0 && instance.setServices) {
      instance.setServices(this.services);
    }
    return instance;
  }
  /**
   * Initialize a worker instance by calling onInit().
   * Ensures onInit is only called once per singleton instance.
   *
   * @param metadata - Worker metadata
   * @param instance - Worker instance to initialize
   */
  async initialize(metadata, instance) {
    if (!instance.onInit) {
      return;
    }
    const isSingleton = metadata.config.singleton !== false;
    if (isSingleton) {
      const existingPromise = this.initPromises.get(metadata.name);
      if (existingPromise) {
        return existingPromise;
      }
      const initPromise = instance.onInit();
      this.initPromises.set(metadata.name, initPromise);
      try {
        await initPromise;
      } catch (error) {
        this.initPromises.delete(metadata.name);
        throw error;
      }
    } else {
      await instance.onInit();
    }
  }
  /**
   * Check if a worker instance has been created.
   *
   * @param name - Worker name
   * @returns True if instance exists
   */
  hasInstance(name) {
    return this.instances.has(name);
  }
  /**
   * Clear all cached instances.
   * Useful for testing or shutdown.
   */
  clear() {
    this.instances.clear();
    this.initPromises.clear();
  }
  /**
   * Get the number of cached instances.
   */
  get instanceCount() {
    return this.instances.size;
  }
};

// src/core/WorkerRegistry.ts
var WORKER_NAME_PATTERN = /^[a-z][a-z0-9-]*[a-z0-9]$|^[a-z]$/;
var MAX_NAME_LENGTH = 64;
var MIN_NAME_LENGTH = 1;
function validateWorkerName(name) {
  if (!name || name.length === 0) {
    throw new ConfigurationError("Worker name cannot be empty");
  }
  if (name.length < MIN_NAME_LENGTH) {
    throw new ConfigurationError(
      `Worker name must be at least ${MIN_NAME_LENGTH} character(s)`,
      { name, minLength: MIN_NAME_LENGTH }
    );
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new ConfigurationError(
      `Worker name exceeds ${MAX_NAME_LENGTH} characters`,
      { name, length: name.length, maxLength: MAX_NAME_LENGTH }
    );
  }
  if (!WORKER_NAME_PATTERN.test(name)) {
    throw new ConfigurationError(
      "Worker name must be kebab-case: lowercase letters, numbers, and hyphens only. Must start with a letter and end with a letter or number.",
      { name, pattern: WORKER_NAME_PATTERN.source }
    );
  }
}
var _WorkerRegistry = class _WorkerRegistry {
  /**
   * Create a new WorkerRegistry.
   *
   * @param factory - Worker factory for instantiation (default: DefaultWorkerFactory)
   */
  constructor(factory) {
    /** Map of worker name to metadata */
    __publicField(this, "workers", /* @__PURE__ */ new Map());
    /** Worker factory for instantiation */
    __publicField(this, "factory");
    this.factory = factory ?? new DefaultWorkerFactory();
  }
  /**
   * Register a worker class explicitly.
   * This is the bundler-safe method that works in all environments.
   *
   * @param workerClass - Worker class to register
   * @throws ConfigurationError if worker name is invalid or class is not a valid worker
   *
   * @example
   * ```typescript
   * registry.register(EmailWorker);
   * ```
   */
  register(workerClass) {
    if (!isWorkerClass(workerClass)) {
      throw new ConfigurationError(
        "Invalid worker class: must have a static config property with a name",
        { className: workerClass.name }
      );
    }
    const config = workerClass.config;
    const name = config.name;
    validateWorkerName(name);
    const existing = this.workers.get(name);
    if (existing) {
      if (existing.workerClass === workerClass) {
        return;
      }
      throw new ConfigurationError(
        `Duplicate worker name: "${name}" is already registered`,
        { name, existingClass: existing.workerClass.name, newClass: workerClass.name }
      );
    }
    const metadata = {
      name,
      config,
      workerClass
    };
    this.workers.set(name, metadata);
  }
  /**
   * Register multiple worker classes.
   *
   * @param workers - Array of worker classes to register
   *
   * @example
   * ```typescript
   * registry.registerAll([EmailWorker, NotificationWorker, ReportWorker]);
   * ```
   */
  registerAll(workers) {
    for (const workerClass of workers) {
      this.register(workerClass);
    }
  }
  /**
   * Auto-discover workers from file system using glob patterns.
   *
   * Note: This is best-effort and may fail in bundled environments
   * (Next.js, Vercel, Lambda) where dynamic imports don't work.
   * Use explicit registration for guaranteed compatibility.
   *
   * @param config - Discovery configuration
   * @returns Array of discovered worker metadata
   *
   * @example
   * ```typescript
   * const discovered = await registry.discover({
   *   paths: ['./workers/**\/*.ts'],
   *   pattern: '*Worker.ts',
   *   eager: true,
   * });
   * ```
   */
  async discover(config) {
    const discovered = [];
    for (const [, workerClass] of _WorkerRegistry.staticRegistry) {
      try {
        this.register(workerClass);
        const metadata = this.workers.get(workerClass.config.name);
        if (metadata) {
          metadata.sourcePath = "static-registry";
          discovered.push(metadata);
        }
      } catch {
      }
    }
    if (config.paths.length > 0 && discovered.length === 0) {
      console.warn(
        "[WorkerRegistry] Auto-discovery is not fully implemented. Use explicit registration with registry.register() or registry.registerAll() for guaranteed compatibility with bundlers."
      );
    }
    return discovered;
  }
  /**
   * Get worker metadata by name.
   *
   * @param name - Worker name
   * @returns Worker metadata or undefined if not found
   *
   * @example
   * ```typescript
   * const metadata = registry.get('email-send');
   * if (metadata) {
   *   console.log(metadata.config);
   * }
   * ```
   */
  get(name) {
    return this.workers.get(name);
  }
  /**
   * Resolve a worker instance by name.
   * Uses lazy instantiation via the WorkerFactory.
   *
   * @param name - Worker name
   * @returns Worker instance
   * @throws WorkerNotFoundError if worker is not registered
   *
   * @example
   * ```typescript
   * const worker = registry.resolve('email-send');
   * await worker.execute(data, context);
   * ```
   */
  resolve(name) {
    const metadata = this.workers.get(name);
    if (!metadata) {
      throw new WorkerNotFoundError(name);
    }
    const instance = this.factory.create(metadata);
    if (metadata.config.singleton !== false) {
      metadata.instance = instance;
    }
    return instance;
  }
  /**
   * Check if a worker is registered.
   *
   * @param name - Worker name
   * @returns True if registered
   */
  has(name) {
    return this.workers.has(name);
  }
  /**
   * Get all registered worker names.
   *
   * @returns Array of worker names
   */
  names() {
    return Array.from(this.workers.keys());
  }
  /**
   * Get all registered worker metadata.
   *
   * @returns Array of worker metadata
   */
  all() {
    return Array.from(this.workers.values());
  }
  /**
   * Iterate over all registered workers.
   *
   * @returns Iterator of [name, metadata] pairs
   */
  entries() {
    return this.workers.entries();
  }
  /**
   * Get the number of registered workers.
   */
  get size() {
    return this.workers.size;
  }
  /**
   * Validate all registered workers.
   * Returns an array of configuration errors.
   *
   * @returns Array of configuration errors (empty if all valid)
   */
  validate() {
    const errors = [];
    for (const [name, metadata] of this.workers) {
      const { config } = metadata;
      const hasStrategy = config.memory?.enabled !== false || config.queue?.enabled !== false || config.cron?.enabled !== false || config.event?.enabled !== false;
      if (!config.memory && !config.queue && !config.cron && !config.event) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has no execution strategies configured`,
            { name }
          )
        );
      } else if (!hasStrategy) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has all strategies disabled`,
            { name }
          )
        );
      }
      if (config.cron?.enabled !== false && config.cron?.schedule) {
        const parts = config.cron.schedule.trim().split(/\s+/);
        if (parts.length < 5 || parts.length > 6) {
          errors.push(
            new ConfigurationError(
              `Worker "${name}" has invalid cron schedule: expected 5-6 fields`,
              { name, schedule: config.cron.schedule }
            )
          );
        }
      }
      if (config.event?.enabled !== false && config.event && !config.event.topic) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has event strategy but no topic configured`,
            { name }
          )
        );
      }
    }
    return errors;
  }
  /**
   * Clear all registered workers.
   * Useful for testing.
   */
  clear() {
    this.workers.clear();
  }
  /**
   * Get the worker factory.
   */
  getFactory() {
    return this.factory;
  }
  // ============================================================================
  // Static Registration (for decorators)
  // ============================================================================
  /**
   * Register a worker class statically.
   * Used by decorators to register workers before JobRunner initialization.
   *
   * @param workerClass - Worker class to register
   */
  static registerClass(workerClass) {
    const cls = workerClass;
    if (!isWorkerClass(workerClass)) {
      throw new ConfigurationError(
        "Invalid worker class: must have a static config property with a name",
        { className: cls.name ?? "unknown" }
      );
    }
    validateWorkerName(workerClass.config.name);
    _WorkerRegistry.staticRegistry.set(workerClass.config.name, workerClass);
  }
  /**
   * Get all statically registered worker classes.
   */
  static getStaticRegistry() {
    return new Map(_WorkerRegistry.staticRegistry);
  }
  /**
   * Clear the static registry.
   * Useful for testing.
   */
  static clearStaticRegistry() {
    _WorkerRegistry.staticRegistry.clear();
  }
};
/** Static registry for decorator-based registration */
__publicField(_WorkerRegistry, "staticRegistry", /* @__PURE__ */ new Map());
var WorkerRegistry = _WorkerRegistry;

// src/middleware/Pipeline.ts
function createMiddlewareContext(options) {
  const { context, data, worker, adapter } = options;
  return {
    // Spread all ExecutionContext fields
    executionId: context.executionId,
    workerName: context.workerName,
    attemptNumber: context.attemptNumber,
    timestamp: context.timestamp,
    strategy: context.strategy,
    log: context.log,
    trace: context.trace,
    metadata: context.metadata,
    updateProgress: context.updateProgress,
    // Middleware-specific fields
    data,
    worker,
    adapter
  };
}
var MiddlewarePipeline = class _MiddlewarePipeline {
  /**
   * Create a new MiddlewarePipeline.
   *
   * @param middleware - Initial middleware to register
   */
  constructor(middleware) {
    /** Registered middleware functions */
    __publicField(this, "middleware", []);
    if (middleware) {
      this.middleware.push(...middleware);
    }
  }
  /**
   * Add middleware to the pipeline.
   * Middleware executes in registration order.
   *
   * @param fn - Middleware function to add
   * @returns this for chaining
   */
  use(fn) {
    this.middleware.push(fn);
    return this;
  }
  /**
   * Add multiple middleware functions.
   *
   * @param fns - Middleware functions to add
   * @returns this for chaining
   */
  useAll(fns) {
    this.middleware.push(...fns);
    return this;
  }
  /**
   * Execute the middleware pipeline.
   *
   * Composes middleware in onion pattern:
   * ```
   * middleware[0] → middleware[1] → ... → middleware[n] → handler
   * ```
   *
   * @param ctx - Middleware context
   * @param handler - Final handler to execute after all middleware
   * @returns Execution result
   */
  async execute(ctx, handler) {
    const composed = this.compose(this.middleware, handler);
    return composed(ctx);
  }
  /**
   * Compose middleware functions into a single function.
   *
   * Uses the onion pattern where each middleware wraps the next.
   * The final handler is called after all middleware.
   *
   * @param middleware - Array of middleware functions
   * @param handler - Final handler
   * @returns Composed function
   */
  compose(middleware, handler) {
    return (ctx) => {
      let index = -1;
      const dispatch = (i) => {
        if (i <= index) {
          return Promise.reject(
            new Error("next() called multiple times in middleware")
          );
        }
        index = i;
        const fn = middleware[i];
        if (!fn) {
          return handler();
        }
        try {
          return fn(ctx, () => dispatch(i + 1));
        } catch (error) {
          return Promise.reject(error);
        }
      };
      return dispatch(0);
    };
  }
  /**
   * Get the number of registered middleware.
   */
  get length() {
    return this.middleware.length;
  }
  /**
   * Get a copy of the registered middleware.
   */
  getMiddleware() {
    return [...this.middleware];
  }
  /**
   * Clear all registered middleware.
   */
  clear() {
    this.middleware.length = 0;
  }
  /**
   * Create a new pipeline with the same middleware.
   */
  clone() {
    return new _MiddlewarePipeline([...this.middleware]);
  }
};

// src/core/EventBus.ts
var EventBus = class {
  constructor() {
    __publicField(this, "listeners", /* @__PURE__ */ new Map());
  }
  /**
   * Subscribe to an event.
   *
   * @param event - The event name to subscribe to
   * @param listener - The callback function to invoke when the event is emitted
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bus.on('job:completed', (event) => {
   *   console.log(`Job completed: ${event.workerName}`);
   * });
   *
   * // Later, unsubscribe
   * unsubscribe();
   * ```
   */
  on(event, listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, /* @__PURE__ */ new Set());
    }
    const eventListeners = this.listeners.get(event);
    eventListeners.add(listener);
    return () => this.off(event, listener);
  }
  /**
   * Unsubscribe from an event.
   *
   * @param event - The event name to unsubscribe from
   * @param listener - The callback function to remove
   * @returns true if the listener was removed, false if it wasn't found
   *
   * @example
   * ```typescript
   * const handler = (event) => console.log(event);
   * bus.on('job:started', handler);
   *
   * // Later, unsubscribe
   * bus.off('job:started', handler);
   * ```
   */
  off(event, listener) {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners) {
      return false;
    }
    return eventListeners.delete(listener);
  }
  /**
   * Emit an event to all subscribed listeners.
   *
   * Listeners are invoked synchronously in the order they were registered.
   * Errors thrown by listeners are caught and logged but do not prevent
   * other listeners from being called.
   *
   * @param event - The event name to emit
   * @param data - The event data to pass to listeners
   *
   * @example
   * ```typescript
   * bus.emit('job:completed', {
   *   executionId: 'abc-123',
   *   workerName: 'send-email',
   *   strategy: 'memory',
   *   timestamp: new Date(),
   *   trace: { traceId: 'trace-1', spanId: 'span-1' },
   *   duration: 150,
   *   result: { sent: true },
   * });
   * ```
   */
  emit(event, data) {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners || eventListeners.size === 0) {
      return;
    }
    for (const listener of eventListeners) {
      try {
        listener(data);
      } catch (error) {
        console.error(`Error in event listener for '${event}':`, error);
      }
    }
  }
  /**
   * Subscribe to an event for a single emission only.
   *
   * The listener will be automatically removed after the first event.
   *
   * @param event - The event name to subscribe to
   * @param listener - The callback function to invoke once
   * @returns A function to unsubscribe before the event fires
   *
   * @example
   * ```typescript
   * bus.once('shutdown:completed', (result) => {
   *   console.log('Shutdown complete:', result.success);
   * });
   * ```
   */
  once(event, listener) {
    const wrappedListener = (data) => {
      this.off(event, wrappedListener);
      listener(data);
    };
    return this.on(event, wrappedListener);
  }
  /**
   * Remove all listeners for a specific event or all events.
   *
   * @param event - Optional event name. If omitted, removes all listeners for all events.
   *
   * @example
   * ```typescript
   * // Remove all listeners for a specific event
   * bus.removeAllListeners('job:completed');
   *
   * // Remove all listeners for all events
   * bus.removeAllListeners();
   * ```
   */
  removeAllListeners(event) {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }
  /**
   * Get the number of listeners for a specific event.
   *
   * @param event - The event name to check
   * @returns The number of listeners registered for the event
   *
   * @example
   * ```typescript
   * const count = bus.listenerCount('job:started');
   * console.log(`${count} listeners for job:started`);
   * ```
   */
  listenerCount(event) {
    return this.listeners.get(event)?.size ?? 0;
  }
  /**
   * Get all event names that have listeners.
   *
   * @returns Array of event names with at least one listener
   *
   * @example
   * ```typescript
   * const events = bus.eventNames();
   * console.log('Active events:', events);
   * ```
   */
  eventNames() {
    const names = [];
    for (const [event, listeners] of this.listeners) {
      if (listeners.size > 0) {
        names.push(event);
      }
    }
    return names;
  }
};

// src/base/WorkerContext.ts
function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const byte6 = bytes[6];
  const byte8 = bytes[8];
  if (byte6 === void 0 || byte8 === void 0) {
    throw new Error("Failed to generate random bytes");
  }
  bytes[6] = byte6 & 15 | 64;
  bytes[8] = byte8 & 63 | 128;
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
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
function generateTraceContext() {
  return {
    traceId: generateUUID().replace(/-/g, ""),
    spanId: generateUUID().replace(/-/g, "").slice(0, 16),
    sampled: true
  };
}
function createExecutionContext(options) {
  const {
    workerName,
    strategy,
    attemptNumber = 1,
    logger = noopLogger,
    trace = generateTraceContext(),
    metadata = {},
    executionId = generateUUID(),
    timestamp = /* @__PURE__ */ new Date(),
    updateProgress
  } = options;
  const context = {
    // Immutable core fields
    executionId,
    workerName,
    attemptNumber,
    timestamp,
    strategy,
    log: logger,
    trace,
    // Mutable metadata envelope
    metadata: { ...metadata },
    // Optional progress update (no-op if not provided)
    updateProgress: updateProgress ?? (async () => {
    })
  };
  Object.freeze(context.trace);
  Object.defineProperties(context, {
    executionId: { writable: false, configurable: false },
    workerName: { writable: false, configurable: false },
    attemptNumber: { writable: false, configurable: false },
    timestamp: { writable: false, configurable: false },
    strategy: { writable: false, configurable: false },
    log: { writable: false, configurable: false },
    trace: { writable: false, configurable: false },
    updateProgress: { writable: false, configurable: false }
    // metadata remains writable
  });
  return context;
}

// src/core/Serializer.ts
var JSONSerializer = class {
  /**
   * Serialize data to a JSON string.
   *
   * @param data - Data to serialize
   * @returns JSON string representation
   */
  serialize(data) {
    return JSON.stringify(data);
  }
  /**
   * Deserialize data from JSON.
   *
   * @param data - JSON string or already-parsed data
   * @returns Deserialized data
   */
  deserialize(data) {
    if (typeof data === "string") {
      return JSON.parse(data);
    }
    return data;
  }
};
var defaultSerializer = new JSONSerializer();

// src/middleware/tracing.ts
function generateSpanId() {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function createTracingMiddleware(options = {}) {
  const {
    generateTrace = generateTraceContext,
    generateSpanId: customGenerateSpanId = generateSpanId,
    createSpan = true
  } = options;
  return async (ctx, next) => {
    let trace = ctx.trace;
    if (!trace || !trace.traceId) {
      trace = generateTrace();
    } else if (createSpan) {
      trace = {
        ...trace,
        parentSpanId: trace.spanId,
        spanId: customGenerateSpanId()
      };
    }
    ctx.metadata._trace = trace;
    ctx.metadata._traceId = trace.traceId;
    ctx.metadata._spanId = trace.spanId;
    return next();
  };
}
createTracingMiddleware();

// src/middleware/logging.ts
function defaultFormatStart(ctx) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    traceId: ctx.trace.traceId,
    spanId: ctx.trace.spanId
  };
}
function defaultFormatComplete(ctx, result, duration) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    status: result.status,
    duration,
    traceId: ctx.trace.traceId
  };
}
function defaultFormatError(ctx, error, duration) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    duration,
    error: {
      name: error.name,
      message: error.message
    },
    traceId: ctx.trace.traceId
  };
}
function createLoggingMiddleware(options = {}) {
  const {
    startLevel = "info",
    completeLevel = "info",
    errorLevel = "error",
    includeDuration = true,
    formatStart = defaultFormatStart,
    formatComplete = defaultFormatComplete,
    formatError = defaultFormatError
  } = options;
  return async (ctx, next) => {
    const startTime = includeDuration ? Date.now() : 0;
    const startData = formatStart(ctx);
    ctx.log[startLevel](startData, `Job started: ${ctx.workerName}`);
    try {
      const result = await next();
      const duration = includeDuration ? Date.now() - startTime : 0;
      const completeData = formatComplete(ctx, result, duration);
      ctx.log[completeLevel](completeData, `Job completed: ${ctx.workerName}`);
      return result;
    } catch (error) {
      const duration = includeDuration ? Date.now() - startTime : 0;
      const errorData = formatError(ctx, error, duration);
      ctx.log[errorLevel](errorData, `Job failed: ${ctx.workerName}`);
      throw error;
    }
  };
}
createLoggingMiddleware();

// src/middleware/timeout.ts
function createTimeoutPromise(ms, workerName, createError) {
  return new Promise((_, reject) => {
    setTimeout(() => {
      const error = createError ? createError(workerName, ms) : new TimeoutError(workerName, ms);
      reject(error);
    }, ms);
  });
}
function createTimeoutMiddleware(options = {}) {
  const { defaultTimeout, maxTimeout, createError } = options;
  return async (ctx, next) => {
    const executionOptions = ctx.metadata._executionOptions;
    let timeout = executionOptions?.timeout ?? defaultTimeout;
    if (!timeout || timeout <= 0) {
      return next();
    }
    if (maxTimeout && timeout > maxTimeout) {
      timeout = maxTimeout;
    }
    return Promise.race([
      next(),
      createTimeoutPromise(timeout, ctx.workerName, createError)
    ]);
  };
}
createTimeoutMiddleware();

// src/middleware/validation.ts
function createValidationMiddleware() {
  return async (ctx, next) => {
    const worker = ctx.worker;
    if (!worker.validate) {
      return next();
    }
    const result = await worker.validate(ctx.data);
    if (!result.valid) {
      throw new ValidationError(ctx.workerName, result.issues ?? []);
    }
    return next();
  };
}

// src/middleware/execution.ts
function createExecutionMiddleware(options = {}) {
  const { wrapErrors = true, callOnError = true } = options;
  return async (ctx, _next) => {
    const worker = ctx.worker;
    const data = ctx.data;
    const executionContext = {
      executionId: ctx.executionId,
      workerName: ctx.workerName,
      attemptNumber: ctx.attemptNumber,
      timestamp: ctx.timestamp,
      strategy: ctx.strategy,
      log: ctx.log,
      trace: ctx.trace,
      metadata: ctx.metadata,
      updateProgress: ctx.updateProgress
    };
    try {
      if (worker.beforeExecute) {
        await worker.beforeExecute(data, executionContext);
      }
      const result = await worker.execute(data, executionContext);
      if (worker.afterExecute) {
        await worker.afterExecute(result, executionContext);
      }
      return {
        status: "completed",
        result
      };
    } catch (error) {
      if (callOnError && worker.onError) {
        try {
          await worker.onError(error, executionContext);
        } catch (onErrorError) {
          ctx.log.warn(
            { error: onErrorError, originalError: error },
            "Error in onError hook"
          );
        }
      }
      if (wrapErrors && !(error instanceof ExecutionError)) {
        throw new ExecutionError(ctx.workerName, error, executionContext);
      }
      throw error;
    }
  };
}
createExecutionMiddleware();

// src/middleware/defaults.ts
function getDefaultMiddleware(options = {}) {
  const middleware = [];
  if (options.tracing !== false) {
    middleware.push(
      createTracingMiddleware(
        typeof options.tracing === "object" ? options.tracing : void 0
      )
    );
  }
  if (options.logging !== false) {
    middleware.push(
      createLoggingMiddleware(
        typeof options.logging === "object" ? options.logging : void 0
      )
    );
  }
  if (options.timeout !== false) {
    middleware.push(
      createTimeoutMiddleware(
        typeof options.timeout === "object" ? options.timeout : void 0
      )
    );
  }
  if (options.validation !== false) {
    middleware.push(createValidationMiddleware());
  }
  if (options.execution !== false) {
    middleware.push(
      createExecutionMiddleware(
        typeof options.execution === "object" ? options.execution : void 0
      )
    );
  }
  return middleware;
}

// src/core/JobSystem.ts
var noopLogger2 = {
  debug: () => {
  },
  info: () => {
  },
  warn: () => {
  },
  error: () => {
  }
};
function isEligible(workerConfig, adapterName) {
  const strategyConfig = workerConfig[adapterName];
  if (strategyConfig === void 0) return false;
  if (typeof strategyConfig === "object" && strategyConfig !== null && "enabled" in strategyConfig && strategyConfig.enabled === false) {
    return false;
  }
  return true;
}
function getEligibleStrategies(workerConfig) {
  const strategies = [];
  const order = ["memory", "queue", "cron", "event"];
  for (const strategy of order) {
    if (isEligible(workerConfig, strategy)) {
      strategies.push(strategy);
    }
  }
  return strategies;
}
var JobRunner = class {
  /**
   * Create a new JobRunner.
   *
   * @param config - JobRunner configuration
   */
  constructor(config = {}) {
    /** Registered adapters by name */
    __publicField(this, "adapters", /* @__PURE__ */ new Map());
    /** Worker registry */
    __publicField(this, "registry");
    /** Worker factory for instantiation */
    __publicField(this, "factory");
    /** Middleware pipeline */
    __publicField(this, "middleware");
    /** Event bus for lifecycle events */
    __publicField(this, "eventBus");
    /** Serializer for data transport */
    __publicField(this, "serializer");
    /** Logger instance */
    __publicField(this, "logger");
    /** Configuration */
    __publicField(this, "config");
    /** Whether the runner has been initialized */
    __publicField(this, "_initialized", false);
    /** Whether the runner is accepting new jobs */
    __publicField(this, "_accepting", true);
    this.config = config;
    this.logger = config.logger ?? noopLogger2;
    this.serializer = config.serializer ?? defaultSerializer;
    this.factory = config.factory ?? new DefaultWorkerFactory();
    this.registry = new WorkerRegistry(this.factory);
    this.eventBus = new EventBus();
    const defaultMiddleware = getDefaultMiddleware();
    this.middleware = new MiddlewarePipeline([
      ...defaultMiddleware,
      ...config.middleware ?? []
    ]);
    if (config.workers) {
      this.registry.registerAll(config.workers);
    }
  }
  // ============================================================================
  // Adapter Management
  // ============================================================================
  /**
   * Register an adapter with the JobRunner.
   *
   * @param adapter - Adapter to register
   * @returns this for chaining
   * @throws ConfigurationError if adapter with same name already registered
   */
  use(adapter) {
    if (this._initialized) {
      throw new ConfigurationError(
        "Cannot add adapters after initialization. Call use() before initialize().",
        { adapterName: adapter.name }
      );
    }
    if (this.adapters.has(adapter.name)) {
      throw new ConfigurationError(
        `Adapter "${adapter.name}" is already registered`,
        { adapterName: adapter.name }
      );
    }
    this.adapters.set(adapter.name, adapter);
    this.logger.debug({ adapter: adapter.name }, "Adapter registered");
    return this;
  }
  /**
   * Get an adapter by name.
   *
   * @param name - Adapter name
   * @returns Adapter or undefined if not found
   */
  getAdapter(name) {
    return this.adapters.get(name);
  }
  /**
   * Get all registered adapter names.
   *
   * @returns Array of adapter names
   */
  getAdapters() {
    return Array.from(this.adapters.keys());
  }
  // ============================================================================
  // Middleware Management
  // ============================================================================
  /**
   * Add middleware to the pipeline.
   *
   * @param fn - Middleware function
   * @returns this for chaining
   */
  useMiddleware(fn) {
    if (this._initialized) {
      throw new ConfigurationError(
        "Cannot add middleware after initialization. Call useMiddleware() before initialize()."
      );
    }
    this.middleware.use(fn);
    return this;
  }
  // ============================================================================
  // Worker Management
  // ============================================================================
  /**
   * Get all registered workers.
   *
   * @returns Array of worker metadata
   */
  getWorkers() {
    return this.registry.all();
  }
  /**
   * Get the worker registry.
   *
   * @returns Worker registry instance
   */
  getRegistry() {
    return this.registry;
  }
  // ============================================================================
  // State Inspection
  // ============================================================================
  /**
   * Check if the runner has been initialized.
   */
  isInitialized() {
    return this._initialized;
  }
  /**
   * Check if the runner is accepting new jobs.
   */
  isAccepting() {
    return this._accepting;
  }
  /**
   * Get the total count of active executions across all adapters.
   */
  getActiveExecutionCount() {
    let count = 0;
    for (const adapter of this.adapters.values()) {
      if (adapter.getActiveExecutionCount) {
        count += adapter.getActiveExecutionCount();
      }
    }
    return count;
  }
  // ============================================================================
  // Event Handling
  // ============================================================================
  /**
   * Subscribe to a JobRunner event.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns Unsubscribe function
   */
  on(event, listener) {
    return this.eventBus.on(event, listener);
  }
  /**
   * Unsubscribe from a JobRunner event.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns True if listener was removed
   */
  off(event, listener) {
    return this.eventBus.off(event, listener);
  }
  /**
   * Subscribe to a JobRunner event for a single emission.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns Unsubscribe function
   */
  once(event, listener) {
    return this.eventBus.once(event, listener);
  }
  // ============================================================================
  // Initialization
  // ============================================================================
  /**
   * Initialize the JobRunner.
   *
   * This method:
   * 1. Validates the worker registry
   * 2. Initializes all adapters
   * 3. Registers workers with eligible adapters
   *
   * @throws ConfigurationError if validation fails
   */
  async initialize() {
    if (this._initialized) {
      this.logger.warn("JobRunner already initialized");
      return;
    }
    this.logger.debug("Initializing JobRunner");
    const validationErrors = this.registry.validate();
    if (validationErrors.length > 0) {
      throw new ConfigurationError(
        `Worker registry validation failed: ${validationErrors.map((e) => e.message).join("; ")}`,
        { errors: validationErrors.map((e) => e.message) }
      );
    }
    if (this.adapters.size === 0) {
      throw new ConfigurationError(
        "No adapters registered. Call use() to add at least one adapter before initialize()."
      );
    }
    const adapterConfig = {
      registry: this.registry,
      factory: this.factory,
      serializer: this.serializer,
      logger: this.logger,
      middleware: this.middleware
    };
    for (const [name, adapter] of this.adapters) {
      this.logger.debug({ adapter: name }, "Initializing adapter");
      await adapter.initialize(adapterConfig);
      this.eventBus.emit("adapter:initialized", { name });
    }
    for (const metadata of this.registry.all()) {
      const eligibleStrategies = getEligibleStrategies(metadata.config);
      for (const strategy of eligibleStrategies) {
        const adapter = this.adapters.get(strategy);
        if (adapter) {
          await adapter.register(metadata);
          this.logger.debug(
            { worker: metadata.name, adapter: strategy },
            "Worker registered with adapter"
          );
        }
      }
      this.eventBus.emit("worker:registered", {
        name: metadata.name,
        strategies: eligibleStrategies
      });
    }
    this._initialized = true;
    this._accepting = true;
    this.logger.info(
      {
        adapters: this.getAdapters(),
        workers: this.registry.names()
      },
      "JobRunner initialized"
    );
  }
  // ============================================================================
  // Execution
  // ============================================================================
  /**
   * Resolve the execution strategy for a job.
   *
   * Priority:
   * 1. Explicit strategy in options
   * 2. Runner default strategy
   * 3. First eligible strategy from worker config
   */
  resolveStrategy(workerConfig, options) {
    if (options?.strategy) {
      return options.strategy;
    }
    if (this.config.defaultStrategy) {
      return this.config.defaultStrategy;
    }
    const eligibleStrategies = getEligibleStrategies(workerConfig);
    if (eligibleStrategies.length > 0) {
      return eligibleStrategies[0];
    }
    throw new ConfigurationError(
      `No eligible strategy found for worker "${workerConfig.name}"`,
      { workerName: workerConfig.name }
    );
  }
  /**
   * Execute a job.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options
   * @returns Execution result
   * @throws WorkerNotFoundError if worker is not registered
   * @throws AdapterNotFoundError if no adapter for the resolved strategy
   */
  async execute(workerName, data, options) {
    if (!this._initialized) {
      throw new ConfigurationError(
        "JobRunner not initialized. Call initialize() before execute()."
      );
    }
    if (!this._accepting) {
      throw new ConfigurationError(
        "JobRunner is not accepting new jobs (shutting down)."
      );
    }
    const metadata = this.registry.get(workerName);
    if (!metadata) {
      throw new WorkerNotFoundError(workerName);
    }
    const strategy = this.resolveStrategy(metadata.config, options);
    const adapter = this.adapters.get(strategy);
    if (!adapter) {
      throw new AdapterNotFoundError(strategy);
    }
    if (!isEligible(metadata.config, strategy)) {
      throw new ConfigurationError(
        `Worker "${workerName}" is not eligible for strategy "${strategy}"`,
        { workerName, strategy }
      );
    }
    return this.executeWithAdapter(
      adapter,
      metadata,
      data,
      options
    );
  }
  /**
   * Execute a job with a specific adapter.
   *
   * @param adapterName - Name of the adapter to use
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options
   * @returns Execution result
   */
  async executeWith(adapterName, workerName, data, options) {
    if (!this._initialized) {
      throw new ConfigurationError(
        "JobRunner not initialized. Call initialize() before executeWith()."
      );
    }
    if (!this._accepting) {
      throw new ConfigurationError(
        "JobRunner is not accepting new jobs (shutting down)."
      );
    }
    const adapter = this.adapters.get(adapterName);
    if (!adapter) {
      throw new AdapterNotFoundError(adapterName);
    }
    const metadata = this.registry.get(workerName);
    if (!metadata) {
      throw new WorkerNotFoundError(workerName);
    }
    return this.executeWithAdapter(
      adapter,
      metadata,
      data,
      options
    );
  }
  /**
   * Internal method to execute a job with a specific adapter.
   */
  async executeWithAdapter(adapter, metadata, data, options) {
    const strategy = adapter.name;
    const trace = options?.trace ?? generateTraceContext();
    const startTime = Date.now();
    const context = createExecutionContext({
      workerName: metadata.name,
      strategy,
      logger: this.config.createChildLogger ? this.config.createChildLogger({
        executionId: "",
        workerName: metadata.name,
        attemptNumber: 1,
        timestamp: /* @__PURE__ */ new Date(),
        strategy,
        log: this.logger,
        trace,
        metadata: {}
      }) : this.logger,
      trace,
      metadata: {}
    });
    this.eventBus.emit("job:started", {
      executionId: context.executionId,
      workerName: metadata.name,
      strategy,
      timestamp: context.timestamp,
      trace
    });
    const worker = this.registry.resolve(metadata.name);
    if (this.factory instanceof DefaultWorkerFactory) {
      await this.factory.initialize(metadata, worker);
    }
    const middlewareContext = createMiddlewareContext({
      context,
      data,
      worker,
      adapter
    });
    const executeWithMiddleware = async () => {
      return this.middleware.execute(middlewareContext, async () => {
        return { status: "completed" };
      });
    };
    try {
      const result = await adapter.dispatch(
        metadata.name,
        data,
        executeWithMiddleware,
        options
      );
      const duration = Date.now() - startTime;
      this.eventBus.emit("job:completed", {
        executionId: context.executionId,
        workerName: metadata.name,
        strategy,
        timestamp: context.timestamp,
        trace,
        duration,
        result: result.result
      });
      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.eventBus.emit("job:failed", {
        executionId: context.executionId,
        workerName: metadata.name,
        strategy,
        timestamp: context.timestamp,
        trace,
        duration,
        error,
        attemptNumber: context.attemptNumber,
        willRetry: false
        // Adapter determines this
      });
      throw error;
    }
  }
  // ============================================================================
  // Graceful Shutdown
  // ============================================================================
  /**
   * Gracefully shutdown the JobRunner.
   *
   * This method:
   * 1. Stops accepting new jobs
   * 2. Waits for in-flight jobs to complete (up to drainTimeout)
   * 3. Shuts down all adapters (with timeout)
   *
   * @param options - Shutdown options
   * @returns Shutdown result
   */
  async shutdown(options = {}) {
    const timeout = options.timeout ?? 3e4;
    const drainTimeout = options.drainTimeout ?? timeout;
    const force = options.force ?? false;
    this.logger.info({ timeout, drainTimeout, force }, "Starting JobRunner shutdown");
    this.eventBus.emit("shutdown:started", { timeout });
    this._accepting = false;
    for (const adapter of this.adapters.values()) {
      if (adapter.stopAccepting) {
        adapter.stopAccepting();
      }
    }
    if (!force) {
      const drainPromises = [];
      for (const adapter of this.adapters.values()) {
        if (adapter.whenIdle) {
          drainPromises.push(adapter.whenIdle());
        }
      }
      if (drainPromises.length > 0) {
        await Promise.race([
          Promise.all(drainPromises),
          this.sleep(drainTimeout)
        ]);
      }
    }
    const shutdownPromises = Array.from(this.adapters.values()).map(
      async (adapter) => {
        try {
          await Promise.race([
            adapter.shutdown(),
            this.sleep(timeout).then(() => {
              throw new Error(`Adapter "${adapter.name}" shutdown timed out`);
            })
          ]);
          return { adapter: adapter.name, success: true };
        } catch (error) {
          this.logger.error(
            { adapter: adapter.name, error },
            "Adapter shutdown failed"
          );
          return {
            adapter: adapter.name,
            success: false,
            error
          };
        }
      }
    );
    const adapterResults = await Promise.allSettled(shutdownPromises);
    this._initialized = false;
    const activeJobsRemaining = this.getActiveExecutionCount();
    const result = {
      success: adapterResults.every(
        (r) => r.status === "fulfilled" && r.value.success
      ),
      activeJobsRemaining,
      adapterResults
    };
    this.eventBus.emit("shutdown:completed", result);
    this.logger.info(
      { success: result.success, activeJobsRemaining },
      "JobRunner shutdown complete"
    );
    return result;
  }
  /**
   * Sleep helper for timeouts.
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
};
function createJobRunner(config) {
  return new JobRunner(config);
}

exports.JobRunner = JobRunner;
exports.createJobRunner = createJobRunner;
//# sourceMappingURL=JobSystem.cjs.map
//# sourceMappingURL=JobSystem.cjs.map