/**
 * TracingMiddleware - Distributed tracing propagation
 *
 * Initializes or propagates TraceContext through job execution.
 * Compatible with OpenTelemetry trace propagation.
 *
 * @packageDocumentation
 */

import type { JobMiddleware, ExecutionResult, TraceContext } from '../types.js';
import { generateTraceContext } from '../base/WorkerContext.js';

/**
 * Options for tracing middleware.
 */
export interface TracingMiddlewareOptions {
  /**
   * Custom trace context generator.
   * Called when no trace context exists.
   */
  generateTrace?: () => TraceContext;

  /**
   * Custom span ID generator.
   * Called to create child spans.
   */
  generateSpanId?: () => string;

  /**
   * Whether to always create a new span (default: true).
   * If false, reuses existing spanId.
   */
  createSpan?: boolean;
}

/**
 * Generate a random span ID (16 hex characters).
 */
function generateSpanId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Create a tracing middleware with custom options.
 *
 * @param options - Tracing options
 * @returns Middleware function
 *
 * @example
 * ```typescript
 * const tracing = createTracingMiddleware({
 *   generateTrace: () => ({
 *     traceId: myTracer.generateTraceId(),
 *     spanId: myTracer.generateSpanId(),
 *     sampled: true,
 *   }),
 * });
 *
 * pipeline.use(tracing);
 * ```
 */
export function createTracingMiddleware(
  options: TracingMiddlewareOptions = {}
): JobMiddleware {
  const {
    generateTrace = generateTraceContext,
    generateSpanId: customGenerateSpanId = generateSpanId,
    createSpan = true,
  } = options;

  return async (ctx, next): Promise<ExecutionResult> => {
    // Ensure trace context exists
    let trace = ctx.trace;

    if (!trace || !trace.traceId) {
      // No trace context - generate a new one
      trace = generateTrace();
    } else if (createSpan) {
      // Create a child span
      trace = {
        ...trace,
        parentSpanId: trace.spanId,
        spanId: customGenerateSpanId(),
      };
    }

    // Update context metadata with trace info
    ctx.metadata._trace = trace;
    ctx.metadata._traceId = trace.traceId;
    ctx.metadata._spanId = trace.spanId;

    // Execute next middleware
    return next();
  };
}

/**
 * Default tracing middleware instance.
 *
 * Generates trace context if not present, creates child spans for each execution.
 */
export const tracingMiddleware: JobMiddleware = createTracingMiddleware();
