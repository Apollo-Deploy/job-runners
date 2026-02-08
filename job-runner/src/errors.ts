/**
 * Error hierarchy for @apollo-deploy/job-runner
 *
 * All errors extend JobRunnerError and include:
 * - Error code for programmatic handling
 * - Context object for debugging
 * - Preserved stack trace
 *
 * Error Hierarchy:
 * ```
 * JobRunnerError (base)
 * ├── WorkerNotFoundError      - Worker name not in registry
 * ├── AdapterNotFoundError     - Adapter name not registered
 * ├── ValidationError          - Worker validation failed
 * ├── ExecutionError           - Worker execution failed
 * ├── ConfigurationError       - Invalid configuration
 * ├── TimeoutError             - Execution timeout exceeded
 * └── ShutdownError            - Shutdown failed
 *
 * RetrySignal (special)        - Middleware-to-Adapter retry communication
 * ```
 *
 * @example
 * ```typescript
 * import {
 *   isJobRunnerError,
 *   isExecutionError,
 *   ValidationError,
 *   ErrorCodes,
 * } from '@apollo-deploy/job-runner/errors';
 *
 * try {
 *   await runner.execute('my-worker', data);
 * } catch (error) {
 *   if (isJobRunnerError(error)) {
 *     switch (error.code) {
 *       case ErrorCodes.VALIDATION_FAILED:
 *         console.log('Validation issues:', (error as ValidationError).issues);
 *         break;
 *       case ErrorCodes.EXECUTION_FAILED:
 *         if (isExecutionError(error)) {
 *           console.log('Original error:', error.originalError);
 *         }
 *         break;
 *       default:
 *         console.log('Job runner error:', error.message);
 *     }
 *   }
 * }
 * ```
 *
 * @packageDocumentation
 */

import type { ExecutionContext, ValidationIssue } from './types.js';

/**
 * Error codes for JobRunner errors.
 */
export const ErrorCodes = {
  WORKER_NOT_FOUND: 'WORKER_NOT_FOUND',
  ADAPTER_NOT_FOUND: 'ADAPTER_NOT_FOUND',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  CONFIGURATION_ERROR: 'CONFIGURATION_ERROR',
  TIMEOUT: 'TIMEOUT',
  SHUTDOWN_ERROR: 'SHUTDOWN_ERROR',
  RETRY_SIGNAL: 'RETRY_SIGNAL',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

/**
 * Base error class for all JobRunner errors.
 *
 * All errors include:
 * - Error code for programmatic handling
 * - Context object for debugging
 * - Preserved stack trace
 */
export class JobRunnerError extends Error {
  /**
   * Create a new JobRunnerError.
   *
   * @param message - Human-readable error message
   * @param code - Machine-readable error code
   * @param context - Additional context for debugging
   */
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly context?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'JobRunnerError';

    // Capture stack trace, excluding the constructor call
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Convert error to a plain object for serialization.
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      context: this.context,
      stack: this.stack,
    };
  }
}

/**
 * Error thrown when a worker is not found in the registry.
 */
export class WorkerNotFoundError extends JobRunnerError {
  constructor(workerName: string) {
    super(
      `Worker not found: ${workerName}`,
      ErrorCodes.WORKER_NOT_FOUND,
      { workerName }
    );
    this.name = 'WorkerNotFoundError';
  }
}

/**
 * Error thrown when an adapter is not found.
 */
export class AdapterNotFoundError extends JobRunnerError {
  constructor(adapterName: string) {
    super(
      `Adapter not found: ${adapterName}`,
      ErrorCodes.ADAPTER_NOT_FOUND,
      { adapterName }
    );
    this.name = 'AdapterNotFoundError';
  }
}

/**
 * Error thrown when worker validation fails.
 */
export class ValidationError extends JobRunnerError {
  /**
   * Create a new ValidationError.
   *
   * @param workerName - Name of the worker that failed validation
   * @param issues - Array of validation issues
   */
  constructor(
    workerName: string,
    public readonly issues: ValidationIssue[]
  ) {
    const issueMessages = issues.map((e) => e.message).join(', ');
    super(
      `Validation failed for ${workerName}: ${issueMessages}`,
      ErrorCodes.VALIDATION_FAILED,
      { workerName, issues }
    );
    this.name = 'ValidationError';
  }
}

/**
 * Error thrown when worker execution fails.
 *
 * This error wraps the original error and preserves its stack trace
 * via the `cause` property and by appending to the stack.
 */
export class ExecutionError extends JobRunnerError {
  /**
   * The original error that caused the execution failure.
   * Also available via the standard `cause` property.
   */
  public readonly originalError: Error;

  /**
   * Create a new ExecutionError.
   *
   * @param workerName - Name of the worker that failed
   * @param originalError - The original error that was thrown
   * @param executionContext - The execution context at the time of failure
   */
  constructor(
    workerName: string,
    originalError: Error,
    public readonly executionContext: Pick<
      ExecutionContext,
      'executionId' | 'attemptNumber' | 'workerName' | 'strategy'
    >
  ) {
    super(
      `Execution failed for ${workerName}: ${originalError.message}`,
      ErrorCodes.EXECUTION_FAILED,
      {
        workerName,
        executionId: executionContext.executionId,
        attemptNumber: executionContext.attemptNumber,
        strategy: executionContext.strategy,
        originalErrorName: originalError.name,
        originalErrorMessage: originalError.message,
      }
    );
    this.name = 'ExecutionError';
    this.originalError = originalError;

    // Set the standard cause property for error chaining
    this.cause = originalError;

    // Preserve the original stack trace by appending it
    if (originalError.stack) {
      this.stack = `${this.stack}\nCaused by: ${originalError.stack}`;
    }
  }

  /**
   * Get the root cause of the error chain.
   */
  getRootCause(): Error {
    let current: Error = this.originalError;
    while (current.cause instanceof Error) {
      current = current.cause;
    }
    return current;
  }
}

/**
 * Error thrown when configuration is invalid.
 */
export class ConfigurationError extends JobRunnerError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCodes.CONFIGURATION_ERROR, details);
    this.name = 'ConfigurationError';
  }
}

/**
 * Error thrown when execution exceeds the configured timeout.
 */
export class TimeoutError extends JobRunnerError {
  constructor(workerName: string, timeout: number) {
    super(
      `Execution timeout for ${workerName} after ${timeout}ms`,
      ErrorCodes.TIMEOUT,
      { workerName, timeout }
    );
    this.name = 'TimeoutError';
  }
}

/**
 * Error thrown when shutdown fails.
 */
export class ShutdownError extends JobRunnerError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCodes.SHUTDOWN_ERROR, details);
    this.name = 'ShutdownError';
  }
}

/**
 * Special signal for middleware-to-adapter retry communication.
 *
 * This is NOT a true error - it's a control flow signal.
 * Middleware throws RetrySignal to request a retry.
 * Adapters catch it and reschedule appropriately.
 *
 * @example
 * ```typescript
 * // In middleware
 * if (shouldRetry(error)) {
 *   throw new RetrySignal(5000, 'Rate limited, backing off');
 * }
 *
 * // In adapter
 * try {
 *   await execute();
 * } catch (error) {
 *   if (error instanceof RetrySignal) {
 *     await this.scheduleRetry(job, error.delay);
 *     return;
 *   }
 *   throw error;
 * }
 * ```
 */
export class RetrySignal extends Error {
  public readonly code = ErrorCodes.RETRY_SIGNAL;

  /**
   * Create a new RetrySignal.
   *
   * @param delay - Suggested delay in milliseconds before retry
   * @param reason - Human-readable reason for the retry
   */
  constructor(
    public readonly delay?: number,
    public readonly reason?: string
  ) {
    super('RETRY');
    this.name = 'RetrySignal';

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

/**
 * Type guard to check if an error is a JobRunnerError.
 */
export function isJobRunnerError(error: unknown): error is JobRunnerError {
  return error instanceof JobRunnerError;
}

/**
 * Type guard to check if an error is a RetrySignal.
 */
export function isRetrySignal(error: unknown): error is RetrySignal {
  return error instanceof RetrySignal;
}

/**
 * Type guard to check if an error is an ExecutionError.
 */
export function isExecutionError(error: unknown): error is ExecutionError {
  return error instanceof ExecutionError;
}
