import { ExecutionStrategy, Logger, TraceContext, ExecutionContext } from '../types.cjs';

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

/**
 * Generate a UUID v4 string.
 * Uses crypto.randomUUID() when available, falls back to manual generation.
 */
declare function generateUUID(): string;
/**
 * Validate that a string is a valid UUID v4.
 */
declare function isValidUUID(value: string): boolean;
/**
 * Generate a default trace context with new trace and span IDs.
 */
declare function generateTraceContext(): TraceContext;
/**
 * Options for creating an ExecutionContext.
 */
interface CreateExecutionContextOptions {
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
declare function createExecutionContext(options: CreateExecutionContextOptions): ExecutionContext;
/**
 * Create a child context for retry attempts.
 *
 * Preserves the executionId and trace context but increments attemptNumber.
 *
 * @param parent - The parent execution context
 * @param options - Override options for the child context
 * @returns A new ExecutionContext for the retry attempt
 */
declare function createRetryContext(parent: ExecutionContext, options?: Partial<CreateExecutionContextOptions>): ExecutionContext;
/**
 * Create a context with updated trace information.
 *
 * Used by tracing middleware to propagate trace context.
 *
 * @param parent - The parent execution context
 * @param trace - The new trace context
 * @returns A new ExecutionContext with updated trace
 */
declare function withTrace(parent: ExecutionContext, trace: TraceContext): ExecutionContext;

export { type CreateExecutionContextOptions, createExecutionContext, createRetryContext, generateTraceContext, generateUUID, isValidUUID, withTrace };
