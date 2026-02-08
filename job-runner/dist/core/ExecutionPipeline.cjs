'use strict';

// src/middleware/Pipeline.ts
function createMiddlewareContext(options) {
  const { context, data, worker, adapter } = options;
  return {
    // Spread all ExecutionContext fields
    executionId: context.executionId,
    workerName: context.workerName,
    attemptNumber: context.attemptNumber,
    timestamp: context.timestamp,
    strategy: context.strategy,
    log: context.log,
    trace: context.trace,
    metadata: context.metadata,
    updateProgress: context.updateProgress,
    // Middleware-specific fields
    data,
    worker,
    adapter
  };
}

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
var noopLogger = {
  debug: () => {
  },
  info: () => {
  },
  warn: () => {
  },
  error: () => {
  }
};
function generateTraceContext() {
  return {
    traceId: generateUUID().replace(/-/g, ""),
    spanId: generateUUID().replace(/-/g, "").slice(0, 16),
    sampled: true
  };
}
function createExecutionContext(options) {
  const {
    workerName,
    strategy,
    attemptNumber = 1,
    logger = noopLogger,
    trace = generateTraceContext(),
    metadata = {},
    executionId = generateUUID(),
    timestamp = /* @__PURE__ */ new Date(),
    updateProgress
  } = options;
  const context = {
    // Immutable core fields
    executionId,
    workerName,
    attemptNumber,
    timestamp,
    strategy,
    log: logger,
    trace,
    // Mutable metadata envelope
    metadata: { ...metadata },
    // Optional progress update (no-op if not provided)
    updateProgress: updateProgress ?? (async () => {
    })
  };
  Object.freeze(context.trace);
  Object.defineProperties(context, {
    executionId: { writable: false, configurable: false },
    workerName: { writable: false, configurable: false },
    attemptNumber: { writable: false, configurable: false },
    timestamp: { writable: false, configurable: false },
    strategy: { writable: false, configurable: false },
    log: { writable: false, configurable: false },
    trace: { writable: false, configurable: false },
    updateProgress: { writable: false, configurable: false }
    // metadata remains writable
  });
  return context;
}

// src/core/ExecutionPipeline.ts
async function executePipeline(options) {
  const {
    metadata,
    data,
    strategy,
    adapter,
    middleware,
    factory,
    logger,
    trace = generateTraceContext(),
    attemptNumber = 1,
    executionId,
    updateProgress
  } = options;
  const startTime = Date.now();
  const context = createExecutionContext({
    workerName: metadata.name,
    strategy,
    logger,
    trace,
    attemptNumber,
    executionId,
    updateProgress
  });
  logger?.debug(
    {
      worker: metadata.name,
      executionId: context.executionId,
      strategy,
      traceId: trace.traceId,
      spanId: trace.spanId
    },
    "Starting pipeline execution"
  );
  const worker = factory.create(metadata);
  const middlewareContext = createMiddlewareContext({
    context,
    data,
    worker,
    adapter
  });
  const result = await middleware.execute(middlewareContext, async () => {
    return { status: "completed" };
  });
  const duration = Date.now() - startTime;
  logger?.debug(
    {
      worker: metadata.name,
      executionId: context.executionId,
      status: result.status,
      duration
    },
    "Pipeline execution completed"
  );
  return {
    ...result,
    context,
    duration
  };
}
function createPipelineExecutor(deps) {
  return async (options) => {
    return executePipeline({
      ...options,
      middleware: deps.middleware,
      factory: deps.factory,
      logger: deps.logger
    });
  };
}

exports.createPipelineExecutor = createPipelineExecutor;
exports.executePipeline = executePipeline;
//# sourceMappingURL=ExecutionPipeline.cjs.map
//# sourceMappingURL=ExecutionPipeline.cjs.map