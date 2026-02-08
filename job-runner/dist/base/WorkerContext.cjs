'use strict';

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
function isValidUUID(value) {
  const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidV4Regex.test(value);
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
function createRetryContext(parent, options) {
  return createExecutionContext({
    workerName: parent.workerName,
    strategy: parent.strategy,
    attemptNumber: parent.attemptNumber + 1,
    logger: parent.log,
    trace: parent.trace,
    metadata: { ...parent.metadata },
    executionId: parent.executionId,
    // Preserve execution ID across retries
    timestamp: /* @__PURE__ */ new Date(),
    // New timestamp for retry
    updateProgress: parent.updateProgress,
    ...options
  });
}
function withTrace(parent, trace) {
  return createExecutionContext({
    workerName: parent.workerName,
    strategy: parent.strategy,
    attemptNumber: parent.attemptNumber,
    logger: parent.log,
    trace,
    metadata: parent.metadata,
    // Share metadata reference
    executionId: parent.executionId,
    timestamp: parent.timestamp,
    updateProgress: parent.updateProgress
  });
}

exports.createExecutionContext = createExecutionContext;
exports.createRetryContext = createRetryContext;
exports.generateTraceContext = generateTraceContext;
exports.generateUUID = generateUUID;
exports.isValidUUID = isValidUUID;
exports.withTrace = withTrace;
//# sourceMappingURL=WorkerContext.cjs.map
//# sourceMappingURL=WorkerContext.cjs.map