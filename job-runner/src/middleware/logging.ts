/**
 * LoggingMiddleware - Structured logging for job execution
 *
 * Logs job start, completion, and errors with execution context.
 *
 * @packageDocumentation
 */

import type { JobMiddleware, ExecutionResult, MiddlewareContext } from '../types.js';

/**
 * Options for logging middleware.
 */
export interface LoggingMiddlewareOptions {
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
  formatComplete?: (
    ctx: MiddlewareContext,
    result: ExecutionResult,
    duration: number
  ) => Record<string, unknown>;

  /**
   * Custom log formatter for error messages.
   */
  formatError?: (
    ctx: MiddlewareContext,
    error: Error,
    duration: number
  ) => Record<string, unknown>;
}

/**
 * Default log formatter for start messages.
 */
function defaultFormatStart(ctx: MiddlewareContext): Record<string, unknown> {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    traceId: ctx.trace.traceId,
    spanId: ctx.trace.spanId,
  };
}

/**
 * Default log formatter for completion messages.
 */
function defaultFormatComplete(
  ctx: MiddlewareContext,
  result: ExecutionResult,
  duration: number
): Record<string, unknown> {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    status: result.status,
    duration,
    traceId: ctx.trace.traceId,
  };
}

/**
 * Default log formatter for error messages.
 */
function defaultFormatError(
  ctx: MiddlewareContext,
  error: Error,
  duration: number
): Record<string, unknown> {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    duration,
    error: {
      name: error.name,
      message: error.message,
    },
    traceId: ctx.trace.traceId,
  };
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
export function createLoggingMiddleware(
  options: LoggingMiddlewareOptions = {}
): JobMiddleware {
  const {
    startLevel = 'info',
    completeLevel = 'info',
    errorLevel = 'error',
    includeDuration = true,
    formatStart = defaultFormatStart,
    formatComplete = defaultFormatComplete,
    formatError = defaultFormatError,
  } = options;

  return async (ctx, next): Promise<ExecutionResult> => {
    const startTime = includeDuration ? Date.now() : 0;

    // Log start
    const startData = formatStart(ctx);
    ctx.log[startLevel](startData, `Job started: ${ctx.workerName}`);

    try {
      // Execute next middleware
      const result = await next();

      // Log completion
      const duration = includeDuration ? Date.now() - startTime : 0;
      const completeData = formatComplete(ctx, result, duration);
      ctx.log[completeLevel](completeData, `Job completed: ${ctx.workerName}`);

      return result;
    } catch (error) {
      // Log error
      const duration = includeDuration ? Date.now() - startTime : 0;
      const errorData = formatError(ctx, error as Error, duration);
      ctx.log[errorLevel](errorData, `Job failed: ${ctx.workerName}`);

      throw error;
    }
  };
}

/**
 * Default logging middleware instance.
 *
 * Logs job start, completion, and errors at appropriate levels.
 */
export const loggingMiddleware: JobMiddleware = createLoggingMiddleware();
