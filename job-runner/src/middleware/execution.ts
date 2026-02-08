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

import type { JobMiddleware, ExecutionResult, ExecutionContext } from '../types.js';
import type { BaseWorker } from '../base/BaseWorker.js';
import { ExecutionError } from '../errors.js';

/**
 * Options for execution middleware.
 */
export interface ExecutionMiddlewareOptions {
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
export function createExecutionMiddleware(
  options: ExecutionMiddlewareOptions = {}
): JobMiddleware {
  const { wrapErrors = true, callOnError = true } = options;

  // Note: Execution middleware is the final middleware in the chain.
  // It does not call next() because it performs the actual worker execution.
  // The _next parameter is required by the JobMiddleware signature but unused.
  return async (ctx, _next): Promise<ExecutionResult> => {
    const worker = ctx.worker as BaseWorker;
    const data = ctx.data;

    // Create a minimal execution context for the worker
    // (MiddlewareContext extends ExecutionContext, so we can pass ctx directly)
    const executionContext: ExecutionContext = {
      executionId: ctx.executionId,
      workerName: ctx.workerName,
      attemptNumber: ctx.attemptNumber,
      timestamp: ctx.timestamp,
      strategy: ctx.strategy,
      log: ctx.log,
      trace: ctx.trace,
      metadata: ctx.metadata,
      updateProgress: ctx.updateProgress,
    };

    try {
      // 1. beforeExecute hook
      if (worker.beforeExecute) {
        await worker.beforeExecute(data, executionContext);
      }

      // 2. Main execution
      const result = await worker.execute(data, executionContext);

      // 3. afterExecute hook
      if (worker.afterExecute) {
        await worker.afterExecute(result, executionContext);
      }

      // Return successful result
      return {
        status: 'completed',
        result,
      };
    } catch (error) {
      // 4. onError hook (always called on failure)
      if (callOnError && worker.onError) {
        try {
          await worker.onError(error as Error, executionContext);
        } catch (onErrorError) {
          // Log but don't replace the original error
          ctx.log.warn(
            { error: onErrorError, originalError: error },
            'Error in onError hook'
          );
        }
      }

      // Wrap error if configured
      if (wrapErrors && !(error instanceof ExecutionError)) {
        throw new ExecutionError(ctx.workerName, error as Error, executionContext);
      }

      throw error;
    }
  };
}

/**
 * Default execution middleware instance.
 *
 * Executes worker with lifecycle hooks and wraps errors in ExecutionError.
 */
export const executionMiddleware: JobMiddleware = createExecutionMiddleware();
