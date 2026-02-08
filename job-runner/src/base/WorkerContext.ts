/**
 * ExecutionContext factory for @apollo-deploy/job-runner
 *
 * Provides a factory function to create ExecutionContext instances with:
 * - UUID v4 generation for executionId
 * - Immutable core fields
 * - Mutable metadata envelope
 *
 * @packageDocumentation
 */

import type {
  ExecutionContext,
  ExecutionStrategy,
  TraceContext,
  Logger,
} from '../types.js';

// ============================================================================
// UUID v4 Generation
// ============================================================================

/**
 * Generate a UUID v4 string.
 * Uses crypto.randomUUID() when available, falls back to manual generation.
 */
export function generateUUID(): string {
  // Use native crypto.randomUUID() if available (Node.js 14.17+, modern browsers)
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // Fallback: Manual UUID v4 generation
  // Format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
  // Where y is one of 8, 9, a, or b
  const bytes = new Uint8Array(16);

  // Use crypto.getRandomValues if available, otherwise Math.random
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // TypeScript safety: ensure bytes are defined
  const byte6 = bytes[6];
  const byte8 = bytes[8];
  if (byte6 === undefined || byte8 === undefined) {
    throw new Error('Failed to generate random bytes');
  }

  // Set version (4) and variant (RFC 4122)
  bytes[6] = (byte6 & 0x0f) | 0x40; // Version 4
  bytes[8] = (byte8 & 0x3f) | 0x80; // Variant RFC 4122

  // Convert to hex string with dashes
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Validate that a string is a valid UUID v4.
 */
export function isValidUUID(value: string): boolean {
  const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidV4Regex.test(value);
}

// ============================================================================
// Default Logger
// ============================================================================

/**
 * No-op logger for when no logger is provided.
 */
const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// ============================================================================
// Default Trace Context
// ============================================================================

/**
 * Generate a default trace context with new trace and span IDs.
 */
export function generateTraceContext(): TraceContext {
  return {
    traceId: generateUUID().replace(/-/g, ''),
    spanId: generateUUID().replace(/-/g, '').slice(0, 16),
    sampled: true,
  };
}

// ============================================================================
// ExecutionContext Factory Options
// ============================================================================

/**
 * Options for creating an ExecutionContext.
 */
export interface CreateExecutionContextOptions {
  /** Worker name (required) */
  workerName: string;
  /** Execution strategy (required) */
  strategy: ExecutionStrategy;
  /** Current attempt number (default: 1) */
  attemptNumber?: number;
  /** Logger instance (default: no-op logger) */
  logger?: Logger;
  /** Trace context (default: generated) */
  trace?: TraceContext;
  /** Initial metadata (default: empty object) */
  metadata?: Record<string, unknown>;
  /** Custom execution ID (default: generated UUID v4) */
  executionId?: string;
  /** Custom timestamp (default: current time) */
  timestamp?: Date;
  /** Progress update callback */
  updateProgress?: (progress: number) => Promise<void>;
}

// ============================================================================
// ExecutionContext Factory
// ============================================================================

/**
 * Create a new ExecutionContext instance.
 *
 * The context follows an "immutable core, mutable envelope" pattern:
 * - Core fields (executionId, workerName, etc.) are readonly and frozen
 * - metadata can be mutated by middleware to pass data between layers
 *
 * @param options - Options for creating the context
 * @returns A new ExecutionContext instance
 *
 * @example
 * ```typescript
 * const context = createExecutionContext({
 *   workerName: 'email-send',
 *   strategy: 'queue',
 *   logger: pino(),
 * });
 *
 * console.log(context.executionId); // UUID v4
 * console.log(context.workerName);  // 'email-send'
 * console.log(context.strategy);    // 'queue'
 *
 * // Middleware can mutate metadata
 * context.metadata.customField = 'value';
 * ```
 */
export function createExecutionContext(
  options: CreateExecutionContextOptions
): ExecutionContext {
  const {
    workerName,
    strategy,
    attemptNumber = 1,
    logger = noopLogger,
    trace = generateTraceContext(),
    metadata = {},
    executionId = generateUUID(),
    timestamp = new Date(),
    updateProgress,
  } = options;

  // Create the context object with immutable core fields
  const context: ExecutionContext = {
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
    updateProgress: updateProgress ?? (async () => {}),
  };

  // Freeze the trace context to prevent accidental mutation
  // (tracing middleware should use setTrace() to replace it wholesale)
  Object.freeze(context.trace);

  // Make core fields non-writable but keep metadata mutable
  Object.defineProperties(context, {
    executionId: { writable: false, configurable: false },
    workerName: { writable: false, configurable: false },
    attemptNumber: { writable: false, configurable: false },
    timestamp: { writable: false, configurable: false },
    strategy: { writable: false, configurable: false },
    log: { writable: false, configurable: false },
    trace: { writable: false, configurable: false },
    updateProgress: { writable: false, configurable: false },
    // metadata remains writable
  });

  return context;
}

/**
 * Create a child context for retry attempts.
 *
 * Preserves the executionId and trace context but increments attemptNumber.
 *
 * @param parent - The parent execution context
 * @param options - Override options for the child context
 * @returns A new ExecutionContext for the retry attempt
 */
export function createRetryContext(
  parent: ExecutionContext,
  options?: Partial<CreateExecutionContextOptions>
): ExecutionContext {
  return createExecutionContext({
    workerName: parent.workerName,
    strategy: parent.strategy,
    attemptNumber: parent.attemptNumber + 1,
    logger: parent.log,
    trace: parent.trace,
    metadata: { ...parent.metadata },
    executionId: parent.executionId, // Preserve execution ID across retries
    timestamp: new Date(), // New timestamp for retry
    updateProgress: parent.updateProgress,
    ...options,
  });
}

/**
 * Create a context with updated trace information.
 *
 * Used by tracing middleware to propagate trace context.
 *
 * @param parent - The parent execution context
 * @param trace - The new trace context
 * @returns A new ExecutionContext with updated trace
 */
export function withTrace(
  parent: ExecutionContext,
  trace: TraceContext
): ExecutionContext {
  return createExecutionContext({
    workerName: parent.workerName,
    strategy: parent.strategy,
    attemptNumber: parent.attemptNumber,
    logger: parent.log,
    trace,
    metadata: parent.metadata, // Share metadata reference
    executionId: parent.executionId,
    timestamp: parent.timestamp,
    updateProgress: parent.updateProgress,
  });
}
