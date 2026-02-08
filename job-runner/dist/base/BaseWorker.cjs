'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/base/BaseWorker.ts
var BaseWorker = class {
  constructor() {
    /**
     * Services injected via dependency injection.
     * Set by the WorkerFactory during instantiation.
     */
    __publicField(this, "services");
  }
  /**
   * Set services for dependency injection.
   * Called by WorkerFactory after instantiation.
   *
   * @param services - Services to inject
   */
  setServices(services) {
    this.services = services;
  }
};
/**
 * Static configuration for this worker.
 * Must be defined on the worker class.
 *
 * @example
 * ```typescript
 * static config: WorkerConfig = {
 *   name: 'my-worker',
 *   singleton: true,
 *   queue: { concurrency: 5 },
 *   memory: { enabled: true },
 * };
 * ```
 */
__publicField(BaseWorker, "config");
function isWorkerClass(cls) {
  if (typeof cls !== "function") return false;
  const workerClass = cls;
  return workerClass.config !== void 0 && typeof workerClass.config === "object" && typeof workerClass.config.name === "string";
}

exports.BaseWorker = BaseWorker;
exports.isWorkerClass = isWorkerClass;
//# sourceMappingURL=BaseWorker.cjs.map
//# sourceMappingURL=BaseWorker.cjs.map