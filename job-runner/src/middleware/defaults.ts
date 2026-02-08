/**
 * Default middleware configuration
 *
 * Provides the standard middleware stack for job execution.
 *
 * @packageDocumentation
 */

import type { JobMiddleware } from '../types.js';
import {
  createTracingMiddleware,
  type TracingMiddlewareOptions,
} from './tracing.js';
import {
  createLoggingMiddleware,
  type LoggingMiddlewareOptions,
} from './logging.js';
import {
  createTimeoutMiddleware,
  type TimeoutMiddlewareOptions,
} from './timeout.js';
import { createValidationMiddleware } from './validation.js';
import {
  createExecutionMiddleware,
  type ExecutionMiddlewareOptions,
} from './execution.js';

/**
 * Options for configuring default middleware.
 */
export interface DefaultMiddlewareOptions {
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
export function getDefaultMiddleware(
  options: DefaultMiddlewareOptions = {}
): JobMiddleware[] {
  const middleware: JobMiddleware[] = [];

  // 1. Tracing middleware
  if (options.tracing !== false) {
    middleware.push(
      createTracingMiddleware(
        typeof options.tracing === 'object' ? options.tracing : undefined
      )
    );
  }

  // 2. Logging middleware
  if (options.logging !== false) {
    middleware.push(
      createLoggingMiddleware(
        typeof options.logging === 'object' ? options.logging : undefined
      )
    );
  }

  // 3. Timeout middleware
  if (options.timeout !== false) {
    middleware.push(
      createTimeoutMiddleware(
        typeof options.timeout === 'object' ? options.timeout : undefined
      )
    );
  }

  // 4. Validation middleware
  if (options.validation !== false) {
    middleware.push(createValidationMiddleware());
  }

  // 5. Execution middleware
  if (options.execution !== false) {
    middleware.push(
      createExecutionMiddleware(
        typeof options.execution === 'object' ? options.execution : undefined
      )
    );
  }

  return middleware;
}
