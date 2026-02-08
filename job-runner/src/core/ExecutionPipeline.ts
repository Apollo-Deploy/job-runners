/**
 * ExecutionPipeline - Unified execution flow for all adapters
 *
 * Provides a consistent way to execute workers through the middleware pipeline,
 * regardless of whether the execution is triggered by:
 * - Direct dispatch (MemoryAdapter)
 * - Queue processing (BullMQAdapter)
 * - Scheduled tick (CronAdapter)
 * - Event emission (EventAdapter)
 *
 * This solves the cross-process execution problem by providing a way to
 * reconstruct the execution context and run through middleware.
 *
 * @packageDocumentation
 */

import type {
  ExecutionContext,
  ExecutionResult,
  ExecutionAdapter,
  WorkerMetadata,
  TraceContext,
  Logger,
  WorkerFactory,
} from '../types.js';
import type { MiddlewarePipeline } from '../middleware/Pipeline.js';
import { createMiddlewareContext } from '../middleware/Pipeline.js';
import { createExecutionContext, generateTraceContext } from '../base/WorkerContext.js';
import type { BaseWorker } from '../base/BaseWorker.js';

/**
 * Options for executing a worker through the pipeline.
 */
export interface ExecutePipelineOptions {
  /** Worker metadata */
  metadata: WorkerMetadata;
  /** Input data for the worker */
  data: unknown;
  /** Execution strategy */
  strategy: 'memory' | 'queue' | 'cron' | 'event';
  /** Adapter handling this execution */
  adapter: ExecutionAdapter;
  /** Middleware pipeline */
  middleware: MiddlewarePipeline;
  /** Worker factory for instantiation */
  factory: WorkerFactory;
  /** Logger instance */
  logger?: Logger;
  /** Trace context (optional, will be generated if not provided) */
  trace?: TraceContext;
  /** Attempt number (default: 1) */
  attemptNumber?: number;
  /** Execution ID (optional, will be generated if not provided) */
  executionId?: string;
  /** Progress update callback */
  updateProgress?: (progress: number) => Promise<void>;
}

/**
 * Result of pipeline execution with additional metadata.
 */
export interface PipelineExecutionResult<TResult = unknown> extends ExecutionResult<TResult> {
  /** Execution context used */
  context: ExecutionContext;
  /** Duration in milliseconds */
  duration: number;
}

/**
 * Execute a worker through the middleware pipeline.
 *
 * This is the canonical way to execute a worker, ensuring:
 * - Consistent execution context creation
 * - Proper middleware pipeline execution
 * - Trace context propagation
 * - Worker lifecycle management
 *
 * @param options - Execution options
 * @returns Execution result with context and duration
 *
 * @example
 * ```typescript
 * // In an adapter processing a job
 * const result = await executePipeline({
 *   metadata: workerMetadata,
 *   data: jobData,
 *   strategy: 'queue',
 *   adapter: this,
 *   middleware: this.middlewarePipeline,
 *   factory: this.factory,
 *   logger: this.logger,
 *   trace: jobTraceContext,
 * });
 * ```
 */
export async function executePipeline<TResult = unknown>(
  options: ExecutePipelineOptions
): Promise<PipelineExecutionResult<TResult>> {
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
    updateProgress,
  } = options;

  const startTime = Date.now();

  // Create execution context
  const context = createExecutionContext({
    workerName: metadata.name,
    strategy,
    logger,
    trace,
    attemptNumber,
    executionId,
    updateProgress,
  });

  logger?.debug(
    {
      worker: metadata.name,
      executionId: context.executionId,
      strategy,
      traceId: trace.traceId,
      spanId: trace.spanId,
    },
    'Starting pipeline execution'
  );

  // Resolve worker instance
  const worker = factory.create<BaseWorker>(metadata);

  // Create middleware context
  const middlewareContext = createMiddlewareContext({
    context,
    data,
    worker,
    adapter,
  });

  // Execute through middleware pipeline
  const result = await middleware.execute(middlewareContext, async () => {
    // This is the final handler - execution middleware handles actual worker execution
    return { status: 'completed' as const };
  });

  const duration = Date.now() - startTime;

  logger?.debug(
    {
      worker: metadata.name,
      executionId: context.executionId,
      status: result.status,
      duration,
    },
    'Pipeline execution completed'
  );

  return {
    ...result,
    context,
    duration,
  } as PipelineExecutionResult<TResult>;
}

/**
 * Create a pipeline executor bound to specific dependencies.
 *
 * Useful for adapters that need to execute multiple jobs with the same
 * middleware, factory, and logger configuration.
 *
 * @param deps - Shared dependencies
 * @returns Bound executor function
 *
 * @example
 * ```typescript
 * // In adapter initialization
 * this.executor = createPipelineExecutor({
 *   middleware: this.middlewarePipeline,
 *   factory: this.factory,
 *   logger: this.logger,
 * });
 *
 * // In job processing
 * const result = await this.executor({
 *   metadata,
 *   data,
 *   strategy: 'queue',
 *   adapter: this,
 *   trace: jobTrace,
 * });
 * ```
 */
export function createPipelineExecutor(deps: {
  middleware: MiddlewarePipeline;
  factory: WorkerFactory;
  logger?: Logger;
}): <TResult = unknown>(
  options: Omit<ExecutePipelineOptions, 'middleware' | 'factory' | 'logger'>
) => Promise<PipelineExecutionResult<TResult>> {
  return async <TResult = unknown>(
    options: Omit<ExecutePipelineOptions, 'middleware' | 'factory' | 'logger'>
  ): Promise<PipelineExecutionResult<TResult>> => {
    return executePipeline<TResult>({
      ...options,
      middleware: deps.middleware,
      factory: deps.factory,
      logger: deps.logger,
    });
  };
}
