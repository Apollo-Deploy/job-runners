import { RateLimitConfig, ValidationResult, ValidationSchema } from './types.cjs';
export { AdapterConfig, AdapterFeature, BackoffConfig, CronStrategyConfig, DiscoveryConfig, ErrorHandler, EventStrategyConfig, ExecutionAdapter, ExecutionContext, ExecutionOptions, ExecutionResult, ExecutionStrategy, JobCompletedEvent, JobFailedEvent, JobMiddleware, JobQueuedEvent, JobRunnerConfig, JobRunnerEvents, JobStartedEvent, Logger, MemoryStrategyConfig, MiddlewareContext, QueueStrategyConfig, Serializer, ShutdownOptions, ShutdownResult, TraceContext, ValidationIssue, WorkerConfig, WorkerFactory, WorkerMetadata } from './types.cjs';
export { AdapterNotFoundError, ConfigurationError, ErrorCodes, ExecutionError, JobRunnerError, RetrySignal, ShutdownError, TimeoutError, ValidationError, WorkerNotFoundError, isExecutionError, isJobRunnerError, isRetrySignal } from './errors.cjs';
export { BaseWorker, WorkerClass, WorkerDataType, WorkerResultType, isWorkerClass } from './base/BaseWorker.cjs';
export { CreateExecutionContextOptions, createExecutionContext, createRetryContext, generateTraceContext, generateUUID, isValidUUID, withTrace } from './base/WorkerContext.cjs';
export { DefaultWorkerFactory, InstantiationMode, WorkerFactoryInterface } from './core/WorkerFactory.cjs';
export { WorkerRegistry, isValidWorkerName, validateWorkerName } from './core/WorkerRegistry.cjs';
export { JSONSerializer, PassthroughSerializer, SuperJSONSerializer, createJSONSerializer, createPassthroughSerializer, createSuperJSONSerializer, defaultSerializer } from './core/Serializer.cjs';
export { EventBus, EventListener, createEventBus } from './core/EventBus.cjs';
export { BaseAdapter } from './core/BaseAdapter.cjs';
export { ExecutePipelineOptions, PipelineExecutionResult, createPipelineExecutor, executePipeline } from './core/ExecutionPipeline.cjs';
export { MemoryAdapter, MemoryAdapterConfig, createMemoryAdapter } from './core/MemoryAdapter.cjs';
export { JobRunner, createJobRunner } from './core/JobSystem.cjs';
export { CreateMiddlewareContextOptions, MiddlewarePipeline, MiddlewarePipeline as MiddlewarePipelineType, createMiddlewareContext, createMiddlewarePipeline } from './middleware/Pipeline.cjs';
export { DefaultMiddlewareOptions, ExecutionMiddlewareOptions, LoggingMiddlewareOptions, TimeoutMiddlewareOptions, TracingMiddlewareOptions, createExecutionMiddleware, createLoggingMiddleware, createTimeoutMiddleware, createTracingMiddleware, createValidationMiddleware, executionMiddleware, getDefaultMiddleware, loggingMiddleware, timeoutMiddleware, tracingMiddleware, validationMiddleware } from './middleware/builtins.cjs';
export { Worker } from './decorators/Worker.cjs';
export { JobHandler, isJobHandler } from './decorators/JobHandler.cjs';
export { JobRunnerPlugin, PluginRegistry } from './plugins/types.cjs';
export { DefaultPluginRegistry, createPluginRegistry } from './plugins/registry.cjs';
export { BackoffStrategies, calculateBackoffDelay, createBackoffStrategy } from './utils/BackoffStrategy.cjs';
export { CircuitBreaker, CircuitBreakerConfig, CircuitBreakerState, createCircuitBreaker } from './utils/CircuitBreaker.cjs';
export { DependencyGraph, createDependencyGraph } from './utils/DependencyGraph.cjs';

/**
 * Rate limiting utilities for job execution
 *
 * @packageDocumentation
 */

/**
 * In-memory rate limiter with TTL support
 */
declare class RateLimiter {
    private config;
    private buckets;
    constructor(config: RateLimitConfig);
    /**
     * Check if a request is allowed under the rate limit
     */
    isAllowed(key?: string): boolean;
    /**
     * Get remaining quota for a key
     */
    getRemaining(key?: string): number;
    /**
     * Get time until reset for a key
     */
    getResetTime(key?: string): number;
    /**
     * Reset a specific key
     */
    reset(key?: string): void;
    /**
     * Clear all buckets
     */
    clear(): void;
    /**
     * Get bucket statistics
     */
    getStats(): {
        totalBuckets: number;
        activeBuckets: number;
    };
}
/**
 * Create a rate limiter from config
 */
declare function createRateLimiter(config: RateLimitConfig): RateLimiter;
/**
 * Rate limit error
 */
declare class RateLimitExceededError extends Error {
    readonly key: string;
    readonly limit: number;
    readonly resetTime: number;
    constructor(key: string, limit: number, resetTime: number);
}

/**
 * Schema validation utilities for job input data
 *
 * @packageDocumentation
 */

/**
 * Validate data against a schema
 */
declare function validateSchema(schema: ValidationSchema, data: unknown): ValidationResult;
/**
 * Create a validation schema wrapper for custom validators
 */
declare function createValidationSchema(validator: (data: unknown) => ValidationResult): ValidationSchema;

export { RateLimitConfig, RateLimitExceededError, RateLimiter, ValidationResult, ValidationSchema, createRateLimiter, createValidationSchema, validateSchema };
