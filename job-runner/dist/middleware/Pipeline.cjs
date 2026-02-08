'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, key + "" , value);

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
function createMiddlewarePipeline(middleware) {
  return new MiddlewarePipeline(middleware);
}

exports.MiddlewarePipeline = MiddlewarePipeline;
exports.createMiddlewareContext = createMiddlewareContext;
exports.createMiddlewarePipeline = createMiddlewarePipeline;
//# sourceMappingURL=Pipeline.cjs.map
//# sourceMappingURL=Pipeline.cjs.map