/**
 * MiddlewarePipeline - Middleware orchestration for job execution
 *
 * Implements the onion/compose pattern where middleware wraps execution
 * in registration order. Every job execution passes through the pipeline.
 *
 * @packageDocumentation
 */

import type {
  ExecutionContext,
  ExecutionResult,
  ExecutionAdapter,
  JobMiddleware,
  MiddlewareContext,
} from '../types.js';
import type { BaseWorker } from '../base/BaseWorker.js';

/**
 * Options for creating a MiddlewareContext.
 */
export interface CreateMiddlewareContextOptions {
  /** Base execution context */
  context: ExecutionContext;
  /** Job input data */
  data: unknown;
  /** Worker instance */
  worker: BaseWorker;
  /** Adapter handling this execution */
  adapter: ExecutionAdapter;
}

/**
 * Create a MiddlewareContext from an ExecutionContext.
 *
 * @param options - Options for creating the context
 * @returns MiddlewareContext with additional middleware-specific fields
 */
export function createMiddlewareContext(
  options: CreateMiddlewareContextOptions
): MiddlewareContext {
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
    adapter,
  };
}

/**
 * Pipeline for executing middleware in order.
 *
 * Implements the onion/compose pattern:
 * - Middleware executes in registration order
 * - Each middleware wraps the next
 * - Errors bubble up through the middleware stack
 *
 * @example
 * ```typescript
 * const pipeline = new MiddlewarePipeline();
 *
 * // Add middleware
 * pipeline.use(loggingMiddleware);
 * pipeline.use(tracingMiddleware);
 * pipeline.use(timeoutMiddleware);
 *
 * // Execute through pipeline
 * const result = await pipeline.execute(context, async () => {
 *   return { status: 'completed', result: await worker.execute(data, context) };
 * });
 * ```
 */
export class MiddlewarePipeline {
  /** Registered middleware functions */
  private readonly middleware: JobMiddleware[] = [];

  /**
   * Create a new MiddlewarePipeline.
   *
   * @param middleware - Initial middleware to register
   */
  constructor(middleware?: JobMiddleware[]) {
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
  use(fn: JobMiddleware): this {
    this.middleware.push(fn);
    return this;
  }

  /**
   * Add multiple middleware functions.
   *
   * @param fns - Middleware functions to add
   * @returns this for chaining
   */
  useAll(fns: JobMiddleware[]): this {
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
  async execute(
    ctx: MiddlewareContext,
    handler: () => Promise<ExecutionResult>
  ): Promise<ExecutionResult> {
    // Compose middleware into a single function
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
  private compose(
    middleware: JobMiddleware[],
    handler: () => Promise<ExecutionResult>
  ): (ctx: MiddlewareContext) => Promise<ExecutionResult> {
    return (ctx: MiddlewareContext): Promise<ExecutionResult> => {
      // Track which middleware has been called to prevent double-calling next()
      let index = -1;

      const dispatch = (i: number): Promise<ExecutionResult> => {
        // Prevent calling next() multiple times
        if (i <= index) {
          return Promise.reject(
            new Error('next() called multiple times in middleware')
          );
        }
        index = i;

        // Get the current middleware or final handler
        const fn = middleware[i];

        // If no more middleware, call the final handler
        if (!fn) {
          return handler();
        }

        // Call the middleware with context and next function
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
  get length(): number {
    return this.middleware.length;
  }

  /**
   * Get a copy of the registered middleware.
   */
  getMiddleware(): JobMiddleware[] {
    return [...this.middleware];
  }

  /**
   * Clear all registered middleware.
   */
  clear(): void {
    this.middleware.length = 0;
  }

  /**
   * Create a new pipeline with the same middleware.
   */
  clone(): MiddlewarePipeline {
    return new MiddlewarePipeline([...this.middleware]);
  }
}

/**
 * Create a middleware pipeline with the given middleware.
 *
 * @param middleware - Middleware functions to include
 * @returns New MiddlewarePipeline instance
 */
export function createMiddlewarePipeline(
  middleware?: JobMiddleware[]
): MiddlewarePipeline {
  return new MiddlewarePipeline(middleware);
}
