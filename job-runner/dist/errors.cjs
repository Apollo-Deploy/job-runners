'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/errors.ts
var ErrorCodes = {
  WORKER_NOT_FOUND: "WORKER_NOT_FOUND",
  ADAPTER_NOT_FOUND: "ADAPTER_NOT_FOUND",
  VALIDATION_FAILED: "VALIDATION_FAILED",
  EXECUTION_FAILED: "EXECUTION_FAILED",
  CONFIGURATION_ERROR: "CONFIGURATION_ERROR",
  TIMEOUT: "TIMEOUT",
  SHUTDOWN_ERROR: "SHUTDOWN_ERROR",
  RETRY_SIGNAL: "RETRY_SIGNAL"
};
var JobRunnerError = class extends Error {
  /**
   * Create a new JobRunnerError.
   *
   * @param message - Human-readable error message
   * @param code - Machine-readable error code
   * @param context - Additional context for debugging
   */
  constructor(message, code, context) {
    super(message);
    this.code = code;
    this.context = context;
    this.name = "JobRunnerError";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
  /**
   * Convert error to a plain object for serialization.
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      context: this.context,
      stack: this.stack
    };
  }
};
var WorkerNotFoundError = class extends JobRunnerError {
  constructor(workerName) {
    super(
      `Worker not found: ${workerName}`,
      ErrorCodes.WORKER_NOT_FOUND,
      { workerName }
    );
    this.name = "WorkerNotFoundError";
  }
};
var AdapterNotFoundError = class extends JobRunnerError {
  constructor(adapterName) {
    super(
      `Adapter not found: ${adapterName}`,
      ErrorCodes.ADAPTER_NOT_FOUND,
      { adapterName }
    );
    this.name = "AdapterNotFoundError";
  }
};
var ValidationError = class extends JobRunnerError {
  /**
   * Create a new ValidationError.
   *
   * @param workerName - Name of the worker that failed validation
   * @param issues - Array of validation issues
   */
  constructor(workerName, issues) {
    const issueMessages = issues.map((e) => e.message).join(", ");
    super(
      `Validation failed for ${workerName}: ${issueMessages}`,
      ErrorCodes.VALIDATION_FAILED,
      { workerName, issues }
    );
    this.issues = issues;
    this.name = "ValidationError";
  }
};
var ExecutionError = class extends JobRunnerError {
  /**
   * Create a new ExecutionError.
   *
   * @param workerName - Name of the worker that failed
   * @param originalError - The original error that was thrown
   * @param executionContext - The execution context at the time of failure
   */
  constructor(workerName, originalError, executionContext) {
    super(
      `Execution failed for ${workerName}: ${originalError.message}`,
      ErrorCodes.EXECUTION_FAILED,
      {
        workerName,
        executionId: executionContext.executionId,
        attemptNumber: executionContext.attemptNumber,
        strategy: executionContext.strategy,
        originalErrorName: originalError.name,
        originalErrorMessage: originalError.message
      }
    );
    this.executionContext = executionContext;
    /**
     * The original error that caused the execution failure.
     * Also available via the standard `cause` property.
     */
    __publicField(this, "originalError");
    this.name = "ExecutionError";
    this.originalError = originalError;
    this.cause = originalError;
    if (originalError.stack) {
      this.stack = `${this.stack}
Caused by: ${originalError.stack}`;
    }
  }
  /**
   * Get the root cause of the error chain.
   */
  getRootCause() {
    let current = this.originalError;
    while (current.cause instanceof Error) {
      current = current.cause;
    }
    return current;
  }
};
var ConfigurationError = class extends JobRunnerError {
  constructor(message, details) {
    super(message, ErrorCodes.CONFIGURATION_ERROR, details);
    this.name = "ConfigurationError";
  }
};
var TimeoutError = class extends JobRunnerError {
  constructor(workerName, timeout) {
    super(
      `Execution timeout for ${workerName} after ${timeout}ms`,
      ErrorCodes.TIMEOUT,
      { workerName, timeout }
    );
    this.name = "TimeoutError";
  }
};
var ShutdownError = class extends JobRunnerError {
  constructor(message, details) {
    super(message, ErrorCodes.SHUTDOWN_ERROR, details);
    this.name = "ShutdownError";
  }
};
var RetrySignal = class extends Error {
  /**
   * Create a new RetrySignal.
   *
   * @param delay - Suggested delay in milliseconds before retry
   * @param reason - Human-readable reason for the retry
   */
  constructor(delay, reason) {
    super("RETRY");
    this.delay = delay;
    this.reason = reason;
    __publicField(this, "code", ErrorCodes.RETRY_SIGNAL);
    this.name = "RetrySignal";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
};
function isJobRunnerError(error) {
  return error instanceof JobRunnerError;
}
function isRetrySignal(error) {
  return error instanceof RetrySignal;
}
function isExecutionError(error) {
  return error instanceof ExecutionError;
}

exports.AdapterNotFoundError = AdapterNotFoundError;
exports.ConfigurationError = ConfigurationError;
exports.ErrorCodes = ErrorCodes;
exports.ExecutionError = ExecutionError;
exports.JobRunnerError = JobRunnerError;
exports.RetrySignal = RetrySignal;
exports.ShutdownError = ShutdownError;
exports.TimeoutError = TimeoutError;
exports.ValidationError = ValidationError;
exports.WorkerNotFoundError = WorkerNotFoundError;
exports.isExecutionError = isExecutionError;
exports.isJobRunnerError = isJobRunnerError;
exports.isRetrySignal = isRetrySignal;
//# sourceMappingURL=errors.cjs.map
//# sourceMappingURL=errors.cjs.map