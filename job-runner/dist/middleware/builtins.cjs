'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, key + "" , value);

// src/base/WorkerContext.ts
function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const byte6 = bytes[6];
  const byte8 = bytes[8];
  if (byte6 === void 0 || byte8 === void 0) {
    throw new Error("Failed to generate random bytes");
  }
  bytes[6] = byte6 & 15 | 64;
  bytes[8] = byte8 & 63 | 128;
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function generateTraceContext() {
  return {
    traceId: generateUUID().replace(/-/g, ""),
    spanId: generateUUID().replace(/-/g, "").slice(0, 16),
    sampled: true
  };
}

// src/middleware/tracing.ts
function generateSpanId() {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function createTracingMiddleware(options = {}) {
  const {
    generateTrace = generateTraceContext,
    generateSpanId: customGenerateSpanId = generateSpanId,
    createSpan = true
  } = options;
  return async (ctx, next) => {
    let trace = ctx.trace;
    if (!trace || !trace.traceId) {
      trace = generateTrace();
    } else if (createSpan) {
      trace = {
        ...trace,
        parentSpanId: trace.spanId,
        spanId: customGenerateSpanId()
      };
    }
    ctx.metadata._trace = trace;
    ctx.metadata._traceId = trace.traceId;
    ctx.metadata._spanId = trace.spanId;
    return next();
  };
}
var tracingMiddleware = createTracingMiddleware();

// src/middleware/logging.ts
function defaultFormatStart(ctx) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    traceId: ctx.trace.traceId,
    spanId: ctx.trace.spanId
  };
}
function defaultFormatComplete(ctx, result, duration) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    status: result.status,
    duration,
    traceId: ctx.trace.traceId
  };
}
function defaultFormatError(ctx, error, duration) {
  return {
    executionId: ctx.executionId,
    workerName: ctx.workerName,
    strategy: ctx.strategy,
    attemptNumber: ctx.attemptNumber,
    duration,
    error: {
      name: error.name,
      message: error.message
    },
    traceId: ctx.trace.traceId
  };
}
function createLoggingMiddleware(options = {}) {
  const {
    startLevel = "info",
    completeLevel = "info",
    errorLevel = "error",
    includeDuration = true,
    formatStart = defaultFormatStart,
    formatComplete = defaultFormatComplete,
    formatError = defaultFormatError
  } = options;
  return async (ctx, next) => {
    const startTime = includeDuration ? Date.now() : 0;
    const startData = formatStart(ctx);
    ctx.log[startLevel](startData, `Job started: ${ctx.workerName}`);
    try {
      const result = await next();
      const duration = includeDuration ? Date.now() - startTime : 0;
      const completeData = formatComplete(ctx, result, duration);
      ctx.log[completeLevel](completeData, `Job completed: ${ctx.workerName}`);
      return result;
    } catch (error) {
      const duration = includeDuration ? Date.now() - startTime : 0;
      const errorData = formatError(ctx, error, duration);
      ctx.log[errorLevel](errorData, `Job failed: ${ctx.workerName}`);
      throw error;
    }
  };
}
var loggingMiddleware = createLoggingMiddleware();

// src/errors.ts
var ErrorCodes = {
  VALIDATION_FAILED: "VALIDATION_FAILED",
  EXECUTION_FAILED: "EXECUTION_FAILED",
  TIMEOUT: "TIMEOUT"};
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

// src/middleware/timeout.ts
function createTimeoutPromise(ms, workerName, createError) {
  return new Promise((_, reject) => {
    setTimeout(() => {
      const error = createError ? createError(workerName, ms) : new TimeoutError(workerName, ms);
      reject(error);
    }, ms);
  });
}
function createTimeoutMiddleware(options = {}) {
  const { defaultTimeout, maxTimeout, createError } = options;
  return async (ctx, next) => {
    const executionOptions = ctx.metadata._executionOptions;
    let timeout = executionOptions?.timeout ?? defaultTimeout;
    if (!timeout || timeout <= 0) {
      return next();
    }
    if (maxTimeout && timeout > maxTimeout) {
      timeout = maxTimeout;
    }
    return Promise.race([
      next(),
      createTimeoutPromise(timeout, ctx.workerName, createError)
    ]);
  };
}
var timeoutMiddleware = createTimeoutMiddleware();

// src/middleware/validation.ts
function createValidationMiddleware() {
  return async (ctx, next) => {
    const worker = ctx.worker;
    if (!worker.validate) {
      return next();
    }
    const result = await worker.validate(ctx.data);
    if (!result.valid) {
      throw new ValidationError(ctx.workerName, result.issues ?? []);
    }
    return next();
  };
}
var validationMiddleware = createValidationMiddleware();

// src/middleware/execution.ts
function createExecutionMiddleware(options = {}) {
  const { wrapErrors = true, callOnError = true } = options;
  return async (ctx, _next) => {
    const worker = ctx.worker;
    const data = ctx.data;
    const executionContext = {
      executionId: ctx.executionId,
      workerName: ctx.workerName,
      attemptNumber: ctx.attemptNumber,
      timestamp: ctx.timestamp,
      strategy: ctx.strategy,
      log: ctx.log,
      trace: ctx.trace,
      metadata: ctx.metadata,
      updateProgress: ctx.updateProgress
    };
    try {
      if (worker.beforeExecute) {
        await worker.beforeExecute(data, executionContext);
      }
      const result = await worker.execute(data, executionContext);
      if (worker.afterExecute) {
        await worker.afterExecute(result, executionContext);
      }
      return {
        status: "completed",
        result
      };
    } catch (error) {
      if (callOnError && worker.onError) {
        try {
          await worker.onError(error, executionContext);
        } catch (onErrorError) {
          ctx.log.warn(
            { error: onErrorError, originalError: error },
            "Error in onError hook"
          );
        }
      }
      if (wrapErrors && !(error instanceof ExecutionError)) {
        throw new ExecutionError(ctx.workerName, error, executionContext);
      }
      throw error;
    }
  };
}
var executionMiddleware = createExecutionMiddleware();

// src/middleware/defaults.ts
function getDefaultMiddleware(options = {}) {
  const middleware = [];
  if (options.tracing !== false) {
    middleware.push(
      createTracingMiddleware(
        typeof options.tracing === "object" ? options.tracing : void 0
      )
    );
  }
  if (options.logging !== false) {
    middleware.push(
      createLoggingMiddleware(
        typeof options.logging === "object" ? options.logging : void 0
      )
    );
  }
  if (options.timeout !== false) {
    middleware.push(
      createTimeoutMiddleware(
        typeof options.timeout === "object" ? options.timeout : void 0
      )
    );
  }
  if (options.validation !== false) {
    middleware.push(createValidationMiddleware());
  }
  if (options.execution !== false) {
    middleware.push(
      createExecutionMiddleware(
        typeof options.execution === "object" ? options.execution : void 0
      )
    );
  }
  return middleware;
}

exports.createExecutionMiddleware = createExecutionMiddleware;
exports.createLoggingMiddleware = createLoggingMiddleware;
exports.createTimeoutMiddleware = createTimeoutMiddleware;
exports.createTracingMiddleware = createTracingMiddleware;
exports.createValidationMiddleware = createValidationMiddleware;
exports.executionMiddleware = executionMiddleware;
exports.getDefaultMiddleware = getDefaultMiddleware;
exports.loggingMiddleware = loggingMiddleware;
exports.timeoutMiddleware = timeoutMiddleware;
exports.tracingMiddleware = tracingMiddleware;
exports.validationMiddleware = validationMiddleware;
//# sourceMappingURL=builtins.cjs.map
//# sourceMappingURL=builtins.cjs.map