'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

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

exports.DefaultWorkerFactory = DefaultWorkerFactory;
//# sourceMappingURL=WorkerFactory.cjs.map
//# sourceMappingURL=WorkerFactory.cjs.map