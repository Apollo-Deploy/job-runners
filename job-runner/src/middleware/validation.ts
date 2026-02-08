/**
 * ValidationMiddleware - Input validation before execution
 *
 * Runs worker.validate() before execution and throws ValidationError
 * if validation fails. Prevents execution of invalid data.
 *
 * @packageDocumentation
 */

import type { JobMiddleware, ExecutionResult } from '../types.js';
import type { BaseWorker } from '../base/BaseWorker.js';
import { ValidationError } from '../errors.js';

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
export function createValidationMiddleware(): JobMiddleware {
  return async (ctx, next): Promise<ExecutionResult> => {
    const worker = ctx.worker as BaseWorker;

    // Skip if worker has no validate method
    if (!worker.validate) {
      return next();
    }

    // Run validation
    const result = await worker.validate(ctx.data);

    // Check validation result
    if (!result.valid) {
      throw new ValidationError(ctx.workerName, result.issues ?? []);
    }

    // Validation passed - continue to next middleware
    return next();
  };
}

/**
 * Default validation middleware instance.
 *
 * Runs worker.validate() and throws ValidationError if invalid.
 */
export const validationMiddleware: JobMiddleware = createValidationMiddleware();
