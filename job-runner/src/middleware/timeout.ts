/**
 * TimeoutMiddleware - Execution timeout enforcement
 *
 * Enforces a configurable timeout on job execution using Promise.race.
 * Throws TimeoutError if execution exceeds the configured limit.
 *
 * @packageDocumentation
 */

import type { JobMiddleware, ExecutionResult, ExecutionOptions } from '../types.js';
import { TimeoutError } from '../errors.js';

/**
 * Options for timeout middleware.
 */
export interface TimeoutMiddlewareOptions {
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
 * Create a promise that rejects after a timeout.
 *
 * @param ms - Timeout in milliseconds
 * @param workerName - Worker name for error message
 * @param createError - Custom error factory
 * @returns Promise that rejects with TimeoutError
 */
function createTimeoutPromise(
  ms: number,
  workerName: string,
  createError?: (workerName: string, timeout: number) => Error
): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => {
      const error = createError
        ? createError(workerName, ms)
        : new TimeoutError(workerName, ms);
      reject(error);
    }, ms);
  });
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
export function createTimeoutMiddleware(
  options: TimeoutMiddlewareOptions = {}
): JobMiddleware {
  const { defaultTimeout, maxTimeout, createError } = options;

  return async (ctx, next): Promise<ExecutionResult> => {
    // Get timeout from execution options or use default
    const executionOptions = ctx.metadata._executionOptions as ExecutionOptions | undefined;
    let timeout = executionOptions?.timeout ?? defaultTimeout;

    // Skip if no timeout configured
    if (!timeout || timeout <= 0) {
      return next();
    }

    // Apply max timeout limit
    if (maxTimeout && timeout > maxTimeout) {
      timeout = maxTimeout;
    }

    // Race execution against timeout
    return Promise.race([
      next(),
      createTimeoutPromise(timeout, ctx.workerName, createError),
    ]);
  };
}

/**
 * Default timeout middleware instance.
 *
 * No default timeout - only applies timeout if specified in execution options.
 */
export const timeoutMiddleware: JobMiddleware = createTimeoutMiddleware();
