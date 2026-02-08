/**
 * @apollo-deploy/job-runner
 *
 * A framework-agnostic job execution system with pluggable execution strategies.
 *
 * ## Features
 * - **Strategy Agnosticism** - Workers define what to do, adapters define how to execute
 * - **Zero Core Dependencies** - Core package has no external runtime dependencies
 * - **Type Safety** - Full TypeScript generics throughout the execution chain
 * - **Middleware-First** - All execution passes through a composable middleware pipeline
 *
 * ## Quick Start
 * ```typescript
 * import { JobRunner, BaseWorker, MemoryAdapter } from '@apollo-deploy/job-runner';
 *
 * class EmailWorker extends BaseWorker<{ to: string }, { sent: boolean }> {
 *   static config = { name: 'email-send', memory: {} };
 *
 *   async execute(data: { to: string }, context: ExecutionContext) {
 *     context.log.info({ to: data.to }, 'Sending email');
 *     return { sent: true };
 *   }
 * }
 *
 * const runner = new JobRunner({ workers: [EmailWorker] });
 * runner.use(new MemoryAdapter());
 * await runner.initialize();
 *
 * const result = await runner.execute('email-send', { to: 'user@example.com' });
 * ```
 *
 * @packageDocumentation
 */

// Core types
export type {
  ExecutionStrategy,
  ExecutionContext,
  ExecutionResult,
  ExecutionOptions,
  WorkerConfig,
  QueueStrategyConfig,
  CronStrategyConfig,
  EventStrategyConfig,
  MemoryStrategyConfig,
  BackoffConfig,
  RateLimitConfig,
  ValidationSchema,
  ErrorHandler,
  TraceContext,
  ValidationResult,
  ValidationIssue,
  WorkerMetadata,
  Logger,
  Serializer,
  WorkerFactory,
  ExecutionAdapter,
  AdapterFeature,
  AdapterConfig,
  JobMiddleware,
  MiddlewareContext,
  JobRunnerConfig,
  DiscoveryConfig,
  ShutdownOptions,
  ShutdownResult,
  JobRunnerEvents,
  JobQueuedEvent,
  JobStartedEvent,
  JobCompletedEvent,
  JobFailedEvent,
} from './types.js';

// Error classes
export {
  JobRunnerError,
  WorkerNotFoundError,
  AdapterNotFoundError,
  ValidationError,
  ExecutionError,
  ConfigurationError,
  TimeoutError,
  ShutdownError,
  RetrySignal,
  isJobRunnerError,
  isRetrySignal,
  isExecutionError,
  ErrorCodes,
} from './errors.js';

// Base classes and utilities
export {
  BaseWorker,
  isWorkerClass,
  type WorkerClass,
  type WorkerDataType,
  type WorkerResultType,
} from './base/BaseWorker.js';

export {
  createExecutionContext,
  createRetryContext,
  withTrace,
  generateUUID,
  isValidUUID,
  generateTraceContext,
  type CreateExecutionContextOptions,
} from './base/WorkerContext.js';

// Core system
export {
  DefaultWorkerFactory,
  type WorkerFactoryInterface,
  type InstantiationMode,
} from './core/WorkerFactory.js';

export {
  WorkerRegistry,
  validateWorkerName,
  isValidWorkerName,
} from './core/WorkerRegistry.js';

export {
  JSONSerializer,
  SuperJSONSerializer,
  PassthroughSerializer,
  createJSONSerializer,
  createSuperJSONSerializer,
  createPassthroughSerializer,
  defaultSerializer,
} from './core/Serializer.js';

export { EventBus, createEventBus, type EventListener } from './core/EventBus.js';

export { BaseAdapter } from './core/BaseAdapter.js';

export {
  executePipeline,
  createPipelineExecutor,
  type ExecutePipelineOptions,
  type PipelineExecutionResult,
} from './core/ExecutionPipeline.js';

export {
  MemoryAdapter,
  createMemoryAdapter,
  type MemoryAdapterConfig,
} from './core/MemoryAdapter.js';

export { JobRunner, createJobRunner } from './core/JobSystem.js';

// Middleware
export {
  MiddlewarePipeline,
  createMiddlewarePipeline,
  createMiddlewareContext,
  type CreateMiddlewareContextOptions,
} from './middleware/Pipeline.js';

export type { MiddlewarePipeline as MiddlewarePipelineType } from './middleware/Pipeline.js';

export {
  createTracingMiddleware,
  tracingMiddleware,
  type TracingMiddlewareOptions,
  createLoggingMiddleware,
  loggingMiddleware,
  type LoggingMiddlewareOptions,
  createTimeoutMiddleware,
  timeoutMiddleware,
  type TimeoutMiddlewareOptions,
  createValidationMiddleware,
  validationMiddleware,
  createExecutionMiddleware,
  executionMiddleware,
  type ExecutionMiddlewareOptions,
  getDefaultMiddleware,
  type DefaultMiddlewareOptions,
} from './middleware/builtins.js';

// Decorators
export { Worker } from './decorators/Worker.js';
export { JobHandler, isJobHandler } from './decorators/JobHandler.js';

// Plugins
export type { JobRunnerPlugin, PluginRegistry } from './plugins/types.js';
export { DefaultPluginRegistry, createPluginRegistry } from './plugins/registry.js';

// Utilities
export {
  calculateBackoffDelay,
  createBackoffStrategy,
  BackoffStrategies,
} from './utils/BackoffStrategy.js';

export {
  CircuitBreaker,
  CircuitBreakerState,
  createCircuitBreaker,
  type CircuitBreakerConfig,
} from './utils/CircuitBreaker.js';

export {
  DependencyGraph,
  createDependencyGraph,
} from './utils/DependencyGraph.js';

export {
  RateLimiter,
  createRateLimiter,
  RateLimitExceededError,
} from './utils/RateLimiter.js';

export {
  validateSchema,
  createValidationSchema,
} from './utils/SchemaValidator.js';
