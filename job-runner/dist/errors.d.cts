import { ExecutionContext, ValidationIssue } from './types.cjs';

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

/**
 * Error codes for JobRunner errors.
 */
declare const ErrorCodes: {
    readonly WORKER_NOT_FOUND: "WORKER_NOT_FOUND";
    readonly ADAPTER_NOT_FOUND: "ADAPTER_NOT_FOUND";
    readonly VALIDATION_FAILED: "VALIDATION_FAILED";
    readonly EXECUTION_FAILED: "EXECUTION_FAILED";
    readonly CONFIGURATION_ERROR: "CONFIGURATION_ERROR";
    readonly TIMEOUT: "TIMEOUT";
    readonly SHUTDOWN_ERROR: "SHUTDOWN_ERROR";
    readonly RETRY_SIGNAL: "RETRY_SIGNAL";
};
type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
/**
 * Base error class for all JobRunner errors.
 *
 * All errors include:
 * - Error code for programmatic handling
 * - Context object for debugging
 * - Preserved stack trace
 */
declare class JobRunnerError extends Error {
    readonly code: ErrorCode;
    readonly context?: Record<string, unknown> | undefined;
    /**
     * Create a new JobRunnerError.
     *
     * @param message - Human-readable error message
     * @param code - Machine-readable error code
     * @param context - Additional context for debugging
     */
    constructor(message: string, code: ErrorCode, context?: Record<string, unknown> | undefined);
    /**
     * Convert error to a plain object for serialization.
     */
    toJSON(): Record<string, unknown>;
}
/**
 * Error thrown when a worker is not found in the registry.
 */
declare class WorkerNotFoundError extends JobRunnerError {
    constructor(workerName: string);
}
/**
 * Error thrown when an adapter is not found.
 */
declare class AdapterNotFoundError extends JobRunnerError {
    constructor(adapterName: string);
}
/**
 * Error thrown when worker validation fails.
 */
declare class ValidationError extends JobRunnerError {
    readonly issues: ValidationIssue[];
    /**
     * Create a new ValidationError.
     *
     * @param workerName - Name of the worker that failed validation
     * @param issues - Array of validation issues
     */
    constructor(workerName: string, issues: ValidationIssue[]);
}
/**
 * Error thrown when worker execution fails.
 *
 * This error wraps the original error and preserves its stack trace
 * via the `cause` property and by appending to the stack.
 */
declare class ExecutionError extends JobRunnerError {
    readonly executionContext: Pick<ExecutionContext, 'executionId' | 'attemptNumber' | 'workerName' | 'strategy'>;
    /**
     * The original error that caused the execution failure.
     * Also available via the standard `cause` property.
     */
    readonly originalError: Error;
    /**
     * Create a new ExecutionError.
     *
     * @param workerName - Name of the worker that failed
     * @param originalError - The original error that was thrown
     * @param executionContext - The execution context at the time of failure
     */
    constructor(workerName: string, originalError: Error, executionContext: Pick<ExecutionContext, 'executionId' | 'attemptNumber' | 'workerName' | 'strategy'>);
    /**
     * Get the root cause of the error chain.
     */
    getRootCause(): Error;
}
/**
 * Error thrown when configuration is invalid.
 */
declare class ConfigurationError extends JobRunnerError {
    constructor(message: string, details?: Record<string, unknown>);
}
/**
 * Error thrown when execution exceeds the configured timeout.
 */
declare class TimeoutError extends JobRunnerError {
    constructor(workerName: string, timeout: number);
}
/**
 * Error thrown when shutdown fails.
 */
declare class ShutdownError extends JobRunnerError {
    constructor(message: string, details?: Record<string, unknown>);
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
declare class RetrySignal extends Error {
    readonly delay?: number | undefined;
    readonly reason?: string | undefined;
    readonly code: "RETRY_SIGNAL";
    /**
     * Create a new RetrySignal.
     *
     * @param delay - Suggested delay in milliseconds before retry
     * @param reason - Human-readable reason for the retry
     */
    constructor(delay?: number | undefined, reason?: string | undefined);
}
/**
 * Type guard to check if an error is a JobRunnerError.
 */
declare function isJobRunnerError(error: unknown): error is JobRunnerError;
/**
 * Type guard to check if an error is a RetrySignal.
 */
declare function isRetrySignal(error: unknown): error is RetrySignal;
/**
 * Type guard to check if an error is an ExecutionError.
 */
declare function isExecutionError(error: unknown): error is ExecutionError;

export { AdapterNotFoundError, ConfigurationError, type ErrorCode, ErrorCodes, ExecutionError, JobRunnerError, RetrySignal, ShutdownError, TimeoutError, ValidationError, WorkerNotFoundError, isExecutionError, isJobRunnerError, isRetrySignal };
