import { TraceContext, JobMiddleware, MiddlewareContext, ExecutionResult } from '../types.cjs';

/**
 * TracingMiddleware - Distributed tracing propagation
 *
 * Initializes or propagates TraceContext through job execution.
 * Compatible with OpenTelemetry trace propagation.
 *
 * @packageDocumentation
 */

/**
 * Options for tracing middleware.
 */
interface TracingMiddlewareOptions {
    /**
     * Custom trace context generator.
     * Called when no trace context exists.
     */
    generateTrace?: () => TraceContext;
    /**
     * Custom span ID generator.
     * Called to create child spans.
     */
    generateSpanId?: () => string;
    /**
     * Whether to always create a new span (default: true).
     * If false, reuses existing spanId.
     */
    createSpan?: boolean;
}
/**
 * Create a tracing middleware with custom options.
 *
 * @param options - Tracing options
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const tracing = createTracingMiddleware({
 *   generateTrace: () => ({
 *     traceId: myTracer.generateTraceId(),
 *     spanId: myTracer.generateSpanId(),
 *     sampled: true,
 *   }),
 * });
 *
 * pipeline.use(tracing);
 * ```
 */
declare function createTracingMiddleware(options?: TracingMiddlewareOptions): JobMiddleware;
/**
 * Default tracing middleware instance.
 *
 * Generates trace context if not present, creates child spans for each execution.
 */
declare const tracingMiddleware: JobMiddleware;

/**
 * LoggingMiddleware - Structured logging for job execution
 *
 * Logs job start, completion, and errors with execution context.
 *
 * @packageDocumentation
 */

/**
 * Options for logging middleware.
 */
interface LoggingMiddlewareOptions {
    /**
     * Log level for start messages (default: 'info').
     */
    startLevel?: 'debug' | 'info';
    /**
     * Log level for completion messages (default: 'info').
     */
    completeLevel?: 'debug' | 'info';
    /**
     * Log level for error messages (default: 'error').
     */
    errorLevel?: 'warn' | 'error';
    /**
     * Whether to include execution duration (default: true).
     */
    includeDuration?: boolean;
    /**
     * Custom log formatter for start messages.
     */
    formatStart?: (ctx: MiddlewareContext) => Record<string, unknown>;
    /**
     * Custom log formatter for completion messages.
     */
    formatComplete?: (ctx: MiddlewareContext, result: ExecutionResult, duration: number) => Record<string, unknown>;
    /**
     * Custom log formatter for error messages.
     */
    formatError?: (ctx: MiddlewareContext, error: Error, duration: number) => Record<string, unknown>;
}
/**
 * Create a logging middleware with custom options.
 *
 * @param options - Logging options
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const logging = createLoggingMiddleware({
 *   startLevel: 'debug',
 *   includeDuration: true,
 *   formatStart: (ctx) => ({
 *     ...defaultFormat(ctx),
 *     customField: 'value',
 *   }),
 * });
 *
 * pipeline.use(logging);
 * ```
 */
declare function createLoggingMiddleware(options?: LoggingMiddlewareOptions): JobMiddleware;
/**
 * Default logging middleware instance.
 *
 * Logs job start, completion, and errors at appropriate levels.
 */
declare const loggingMiddleware: JobMiddleware;

/**
 * TimeoutMiddleware - Execution timeout enforcement
 *
 * Enforces a configurable timeout on job execution using Promise.race.
 * Throws TimeoutError if execution exceeds the configured limit.
 *
 * @packageDocumentation
 */

/**
 * Options for timeout middleware.
 */
interface TimeoutMiddlewareOptions {
    /**
     * Default timeout in milliseconds.
     * Applied when no timeout is specified in execution options.
     * Set to 0 or undefined to disable default timeout.
     */
    defaultTimeout?: number;
    /**
     * Maximum allowed timeout in milliseconds.
     * Prevents excessively long timeouts.
     */
    maxTimeout?: number;
    /**
     * Custom timeout error factory.
     */
    createError?: (workerName: string, timeout: number) => Error;
}
/**
 * Create a timeout middleware with custom options.
 *
 * @param options - Timeout options
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const timeout = createTimeoutMiddleware({
 *   defaultTimeout: 30000, // 30 seconds
 *   maxTimeout: 300000,    // 5 minutes max
 * });
 *
 * pipeline.use(timeout);
 * ```
 */
declare function createTimeoutMiddleware(options?: TimeoutMiddlewareOptions): JobMiddleware;
/**
 * Default timeout middleware instance.
 *
 * No default timeout - only applies timeout if specified in execution options.
 */
declare const timeoutMiddleware: JobMiddleware;

/**
 * ValidationMiddleware - Input validation before execution
 *
 * Runs worker.validate() before execution and throws ValidationError
 * if validation fails. Prevents execution of invalid data.
 *
 * @packageDocumentation
 */

/**
 * Create a validation middleware.
 *
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const validation = createValidationMiddleware();
 * pipeline.use(validation);
 * ```
 */
declare function createValidationMiddleware(): JobMiddleware;
/**
 * Default validation middleware instance.
 *
 * Runs worker.validate() and throws ValidationError if invalid.
 */
declare const validationMiddleware: JobMiddleware;

/**
 * ExecutionMiddleware - Worker execution with lifecycle hooks
 *
 * Executes worker.execute() wrapped in lifecycle hooks:
 * - beforeExecute (before execution)
 * - execute (main execution)
 * - afterExecute (after successful execution)
 * - onError (on any error)
 *
 * @packageDocumentation
 */

/**
 * Options for execution middleware.
 */
interface ExecutionMiddlewareOptions {
    /**
     * Whether to wrap errors in ExecutionError (default: true).
     */
    wrapErrors?: boolean;
    /**
     * Whether to call onError hook on failure (default: true).
     */
    callOnError?: boolean;
}
/**
 * Create an execution middleware with custom options.
 *
 * @param options - Execution options
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const execution = createExecutionMiddleware({
 *   wrapErrors: true,
 *   callOnError: true,
 * });
 *
 * pipeline.use(execution);
 * ```
 */
declare function createExecutionMiddleware(options?: ExecutionMiddlewareOptions): JobMiddleware;
/**
 * Default execution middleware instance.
 *
 * Executes worker with lifecycle hooks and wraps errors in ExecutionError.
 */
declare const executionMiddleware: JobMiddleware;

/**
 * Default middleware configuration
 *
 * Provides the standard middleware stack for job execution.
 *
 * @packageDocumentation
 */

/**
 * Options for configuring default middleware.
 */
interface DefaultMiddlewareOptions {
    /**
     * Tracing middleware options.
     * Set to false to disable tracing middleware.
     */
    tracing?: TracingMiddlewareOptions | false;
    /**
     * Logging middleware options.
     * Set to false to disable logging middleware.
     */
    logging?: LoggingMiddlewareOptions | false;
    /**
     * Timeout middleware options.
     * Set to false to disable timeout middleware.
     */
    timeout?: TimeoutMiddlewareOptions | false;
    /**
     * Whether to include validation middleware (default: true).
     * Set to false to disable validation middleware.
     */
    validation?: boolean;
    /**
     * Execution middleware options.
     * Set to false to disable execution middleware.
     */
    execution?: ExecutionMiddlewareOptions | false;
}
/**
 * Get the default middleware stack.
 *
 * Default order:
 * 1. TracingMiddleware - Propagate/generate trace context
 * 2. LoggingMiddleware - Log execution start/end
 * 3. TimeoutMiddleware - Enforce execution timeout
 * 4. ValidationMiddleware - Run worker.validate()
 * 5. ExecutionMiddleware - Execute worker with lifecycle hooks
 *
 * @param options - Options to customize default middleware
 * @returns Array of middleware functions
 *
 * @example
 * ```typescript
 * // Get default middleware
 * const middleware = getDefaultMiddleware();
 *
 * // Customize middleware
 * const middleware = getDefaultMiddleware({
 *   timeout: { defaultTimeout: 30000 },
 *   logging: { startLevel: 'debug' },
 * });
 *
 * // Disable specific middleware
 * const middleware = getDefaultMiddleware({
 *   tracing: false,
 *   logging: false,
 * });
 * ```
 */
declare function getDefaultMiddleware(options?: DefaultMiddlewareOptions): JobMiddleware[];

export { type DefaultMiddlewareOptions, type ExecutionMiddlewareOptions, type LoggingMiddlewareOptions, type TimeoutMiddlewareOptions, type TracingMiddlewareOptions, createExecutionMiddleware, createLoggingMiddleware, createTimeoutMiddleware, createTracingMiddleware, createValidationMiddleware, executionMiddleware, getDefaultMiddleware, loggingMiddleware, timeoutMiddleware, tracingMiddleware, validationMiddleware };
