'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/errors.ts
var ErrorCodes = {
  WORKER_NOT_FOUND: "WORKER_NOT_FOUND",
  CONFIGURATION_ERROR: "CONFIGURATION_ERROR"};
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
var ConfigurationError = class extends JobRunnerError {
  constructor(message, details) {
    super(message, ErrorCodes.CONFIGURATION_ERROR, details);
    this.name = "ConfigurationError";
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
function isValidWorkerName(name) {
  if (!name || name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    return false;
  }
  return WORKER_NAME_PATTERN.test(name);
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

exports.WorkerRegistry = WorkerRegistry;
exports.isValidWorkerName = isValidWorkerName;
exports.validateWorkerName = validateWorkerName;
//# sourceMappingURL=WorkerRegistry.cjs.map
//# sourceMappingURL=WorkerRegistry.cjs.map