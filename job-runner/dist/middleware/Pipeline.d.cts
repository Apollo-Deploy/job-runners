import { JobMiddleware, MiddlewareContext, ExecutionResult, ExecutionContext, ExecutionAdapter } from '../types.cjs';
import { BaseWorker } from '../base/BaseWorker.cjs';

/**
 * MiddlewarePipeline - Middleware orchestration for job execution
 *
 * Implements the onion/compose pattern where middleware wraps execution
 * in registration order. Every job execution passes through the pipeline.
 *
 * @packageDocumentation
 */

/**
 * Options for creating a MiddlewareContext.
 */
interface CreateMiddlewareContextOptions {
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
declare function createMiddlewareContext(options: CreateMiddlewareContextOptions): MiddlewareContext;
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
declare class MiddlewarePipeline {
    /** Registered middleware functions */
    private readonly middleware;
    /**
     * Create a new MiddlewarePipeline.
     *
     * @param middleware - Initial middleware to register
     */
    constructor(middleware?: JobMiddleware[]);
    /**
     * Add middleware to the pipeline.
     * Middleware executes in registration order.
     *
     * @param fn - Middleware function to add
     * @returns this for chaining
     */
    use(fn: JobMiddleware): this;
    /**
     * Add multiple middleware functions.
     *
     * @param fns - Middleware functions to add
     * @returns this for chaining
     */
    useAll(fns: JobMiddleware[]): this;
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
    execute(ctx: MiddlewareContext, handler: () => Promise<ExecutionResult>): Promise<ExecutionResult>;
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
    private compose;
    /**
     * Get the number of registered middleware.
     */
    get length(): number;
    /**
     * Get a copy of the registered middleware.
     */
    getMiddleware(): JobMiddleware[];
    /**
     * Clear all registered middleware.
     */
    clear(): void;
    /**
     * Create a new pipeline with the same middleware.
     */
    clone(): MiddlewarePipeline;
}
/**
 * Create a middleware pipeline with the given middleware.
 *
 * @param middleware - Middleware functions to include
 * @returns New MiddlewarePipeline instance
 */
declare function createMiddlewarePipeline(middleware?: JobMiddleware[]): MiddlewarePipeline;

export { type CreateMiddlewareContextOptions, MiddlewarePipeline, createMiddlewareContext, createMiddlewarePipeline };
