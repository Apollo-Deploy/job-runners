/**
 * Core type definitions for @apollo-deploy/job-runner
 *
 * This module exports all the core interfaces and types used throughout
 * the job runner system. Import types from here for type-only imports:
 *
 * ```typescript
 * import type {
 *   ExecutionContext,
 *   ExecutionResult,
 *   WorkerConfig,
 * } from '@apollo-deploy/job-runner/types';
 * ```
 *
 * @packageDocumentation
 */

// ============================================================================
// Execution Strategy Types
// ============================================================================

/**
 * Execution strategy determines how a job is executed.
 *
 * - `memory`: In-process execution (synchronous, same event loop)
 * - `queue`: Background queue execution (BullMQ/Redis, async)
 * - `cron`: Scheduled execution (time-based triggers)
 * - `event`: Event-driven execution (reactive to events)
 *
 * @example
 * ```typescript
 * // Configure worker for multiple strategies
 * static config: WorkerConfig = {
 *   name: 'my-worker',
 *   memory: { concurrency: 10 },  // Enable memory strategy
 *   queue: { attempts: 3 },       // Enable queue strategy
 * };
 *
 * // Execute with specific strategy
 * await runner.execute('my-worker', data, { strategy: 'queue' });
 * ```
 */
export type ExecutionStrategy = 'memory' | 'queue' | 'cron' | 'event';

// ============================================================================
// Trace Context
// ============================================================================

/**
 * Distributed tracing context for correlating job executions.
 * Compatible with OpenTelemetry trace propagation.
 */
export interface TraceContext {
  /** Root trace identifier */
  readonly traceId: string;
  /** Current span identifier */
  readonly spanId: string;
  /** Parent span identifier (for nesting) */
  readonly parentSpanId?: string;
  /** Whether to record this trace */
  readonly sampled?: boolean;
  /** Cross-cutting concerns (baggage) */
  readonly baggage?: Record<string, string>;
}

// ============================================================================
// Logger Interface
// ============================================================================

/**
 * Minimal logger interface for structured logging.
 * Compatible with pino, winston, and other popular loggers.
 */
export interface Logger {
  debug(msg: string, ...args: unknown[]): void;
  debug(obj: object, msg?: string, ...args: unknown[]): void;
  info(msg: string, ...args: unknown[]): void;
  info(obj: object, msg?: string, ...args: unknown[]): void;
  warn(msg: string, ...args: unknown[]): void;
  warn(obj: object, msg?: string, ...args: unknown[]): void;
  error(msg: string, ...args: unknown[]): void;
  error(obj: object, msg?: string, ...args: unknown[]): void;
}

// ============================================================================
// Execution Context
// ============================================================================

/**
 * Execution context provided to all workers during job execution.
 *
 * Follows an "immutable core, mutable envelope" pattern:
 * - Core fields (executionId, workerName, etc.) are readonly
 * - metadata can be mutated by middleware to pass data between layers
 *
 * @example
 * ```typescript
 * async execute(data: MyData, context: ExecutionContext): Promise<MyResult> {
 *   // Access execution metadata
 *   context.log.info({
 *     executionId: context.executionId,
 *     attempt: context.attemptNumber,
 *   }, 'Processing job');
 *
 *   // Update progress (if supported by adapter)
 *   await context.updateProgress?.(50);
 *
 *   // Access trace context for distributed tracing
 *   const { traceId, spanId } = context.trace;
 *
 *   // Use mutable metadata for middleware communication
 *   context.metadata.customField = 'value';
 *
 *   return { success: true };
 * }
 * ```
 */
export interface ExecutionContext {
  /** Unique identifier for this execution (UUID v4) */
  readonly executionId: string;
  /** Name of the worker being executed */
  readonly workerName: string;
  /** Current attempt number (1-based) */
  readonly attemptNumber: number;
  /** Timestamp when execution started */
  readonly timestamp: Date;
  /** Execution strategy being used */
  readonly strategy: ExecutionStrategy;
  /** Structured logger for this execution */
  readonly log: Logger;
  /** Distributed tracing context */
  readonly trace: TraceContext;
  /** Mutable metadata envelope for middleware communication */
  metadata: Record<string, unknown>;
  /**
   * Update job progress (0-100).
   * No-op if the underlying adapter doesn't support progress tracking.
   */
  updateProgress?(progress: number): Promise<void>;
}

// ============================================================================
// Execution Result
// ============================================================================

/**
 * Result of a job execution.
 *
 * Note: Errors are always thrown, never returned as `success: false`.
 * ExecutionResult represents accepted or completed work only.
 */
export interface ExecutionResult<TResult = unknown> {
  /** The result value (present for sync adapters like Memory) */
  result?: TResult;
  /** Job ID (present for queue adapters like BullMQ) */
  jobId?: string;
  /** Execution status */
  status: 'completed' | 'queued' | 'emitted' | 'deduplicated';
}

// ============================================================================
// Execution Options
// ============================================================================

/**
 * Options for job execution.
 */
export interface ExecutionOptions {
  /** Override the default execution strategy */
  strategy?: ExecutionStrategy;
  /** Delay execution by this many milliseconds */
  delay?: number;
  /** Job priority (higher = more important) */
  priority?: number;
  /** Maximum number of retry attempts */
  attempts?: number;
  /** Custom job ID (for idempotency) */
  jobId?: string;
  /** Execution timeout in milliseconds */
  timeout?: number;
  /** Idempotency key for deduplication */
  idempotencyKey?: string;
  /** Trace context for distributed tracing */
  trace?: TraceContext;
}

// ============================================================================
// Backoff Configuration
// ============================================================================

/**
 * Configuration for retry backoff strategies.
 */
export interface BackoffConfig {
  /** Backoff type */
  type: 'fixed' | 'exponential' | 'custom';
  /** Base delay in milliseconds */
  delay?: number;
  /** Maximum delay in milliseconds (for exponential backoff) */
  maxDelay?: number;
  /** Custom backoff calculation function */
  calculate?: (attemptsMade: number) => number;
}

// ============================================================================
// Rate Limiting Configuration
// ============================================================================

/**
 * Configuration for rate limiting jobs.
 */
export interface RateLimitConfig {
  /** Maximum number of jobs in the window */
  max: number;
  /** Time window in milliseconds */
  duration: number;
  /** Optional function to group rate limits (e.g., by user ID) */
  groupKey?: (job: { data: unknown; metadata?: Record<string, unknown> }) => string;
}

// ============================================================================
// Error Handler
// ============================================================================

/**
 * Custom error handler for worker-specific error handling.
 */
export type ErrorHandler = (
  error: Error,
  job: { data: unknown; metadata?: Record<string, unknown> },
  context: ExecutionContext
) => Promise<void>;

// ============================================================================
// Validation Schema
// ============================================================================

/**
 * Validation schema for job input data.
 * Compatible with Zod, Yup, and other schema validation libraries.
 */
export interface ValidationSchema {
  /** Parse and validate data */
  parse(data: unknown): unknown;
  /** Safe parse that returns result object */
  safeParse?(data: unknown): { success: boolean; data?: unknown; error?: unknown };
}

// ============================================================================
// Strategy-Specific Configurations
// ============================================================================

/**
 * Configuration for queue-based execution strategy.
 */
export interface QueueStrategyConfig {
  /** Whether this strategy is enabled (default: true when section exists) */
  enabled?: boolean;
  /** Queue name (default: 'default') */
  queueName?: string;
  /** Maximum concurrent executions (default: 5) */
  concurrency?: number;
  /** Maximum retry attempts (default: 3) */
  attempts?: number;
  /** Backoff configuration (default: exponential, 1000ms) */
  backoff?: BackoffConfig;
  /** Rate limiting configuration */
  rateLimit?: RateLimitConfig;
  /** Resource isolation group */
  isolationGroup?: string;
}

/**
 * Configuration for cron-based execution strategy.
 */
export interface CronStrategyConfig {
  /** Whether this strategy is enabled (default: true when section exists) */
  enabled?: boolean;
  /** Cron expression (required) */
  schedule: string;
  /** Timezone (default: 'UTC') */
  timezone?: string;
  /** Prevent overlapping executions (default: true) */
  preventOverlap?: boolean;
}

/**
 * Configuration for event-driven execution strategy.
 */
export interface EventStrategyConfig {
  /** Whether this strategy is enabled (default: true when section exists) */
  enabled?: boolean;
  /** Event topic to subscribe to (required) */
  topic: string;
}

/**
 * Configuration for in-memory execution strategy.
 */
export interface MemoryStrategyConfig {
  /** Whether this strategy is enabled (default: true when section exists) */
  enabled?: boolean;
  /** Maximum concurrent executions (default: Infinity) */
  concurrency?: number;
}

// ============================================================================
// Worker Configuration
// ============================================================================

/**
 * Static configuration for a worker class.
 *
 * @example
 * ```typescript
 * class EmailWorker extends BaseWorker<EmailData, EmailResult> {
 *   static config: WorkerConfig = {
 *     name: 'email-send',           // Required: unique worker name
 *     singleton: true,              // Reuse instance (default: true)
 *     timeout: 30000,               // 30 second timeout
 *     schema: z.object({            // Zod validation schema
 *       to: z.string().email(),
 *       subject: z.string(),
 *     }),
 *     errorHandler: async (error, job, context) => {
 *       if (error instanceof NetworkError) {
 *         await notifyOps('Network issue', error);
 *       }
 *     },
 *     middleware: [authMiddleware, metricsMiddleware],
 *     tags: ['email', 'notifications'],
 *     memory: {                     // Enable memory strategy
 *       concurrency: 10,
 *     },
 *     queue: {                      // Enable queue strategy
 *       queueName: 'emails',
 *       concurrency: 5,
 *       attempts: 3,
 *       backoff: { type: 'exponential', delay: 1000 },
 *       rateLimit: { max: 100, duration: 60000 },
 *       isolationGroup: 'io-bound',
 *     },
 *     cron: {                       // Enable cron strategy
 *       schedule: '0 * * * *',      // Every hour
 *       timezone: 'UTC',
 *       preventOverlap: true,
 *     },
 *     event: {                      // Enable event strategy
 *       topic: 'user.created',
 *     },
 *   };
 *
 *   async execute(data: EmailData, context: ExecutionContext) {
 *     // ...
 *   }
 * }
 * ```
 */
export interface WorkerConfig {
  /** Unique worker name (kebab-case, 1-64 chars) */
  name: string;
  /** Reuse worker instance across executions (default: true) */
  singleton?: boolean;
  /** Global execution timeout in milliseconds */
  timeout?: number;
  /** Validation schema for input data (Zod, Yup, etc.) */
  schema?: ValidationSchema;
  /** Custom error handler for this worker */
  errorHandler?: ErrorHandler;
  /** Custom middleware pipeline for this worker */
  middleware?: JobMiddleware[];
  /** Tags for monitoring, filtering, and organization */
  tags?: string[];
  /** Queue strategy configuration */
  queue?: QueueStrategyConfig;
  /** Cron strategy configuration */
  cron?: CronStrategyConfig;
  /** Event strategy configuration */
  event?: EventStrategyConfig;
  /** Memory strategy configuration */
  memory?: MemoryStrategyConfig;
}

// ============================================================================
// Validation
// ============================================================================

/**
 * A single validation issue.
 */
export interface ValidationIssue {
  /** JSON path to the invalid field */
  path?: string;
  /** Human-readable error message */
  message: string;
  /** Machine-readable error code */
  code?: string;
}

/**
 * Result of worker validation.
 */
export interface ValidationResult {
  /** Whether validation passed */
  valid: boolean;
  /** Validation issues (if any) */
  issues?: ValidationIssue[];
}

// ============================================================================
// Worker Metadata
// ============================================================================

/**
 * Internal registry entry for a worker.
 */
export interface WorkerMetadata {
  /** Worker name */
  name: string;
  /** Normalized worker configuration */
  config: WorkerConfig;
  /** Worker class constructor */
  workerClass: new (...args: unknown[]) => unknown;
  /** Source file path (if discovered) */
  sourcePath?: string;
  /** Cached worker instance (for singletons) */
  instance?: unknown;
}

// ============================================================================
// Serializer
// ============================================================================

/**
 * Interface for data serialization across adapter boundaries.
 */
export interface Serializer {
  /** Serialize data for transport */
  serialize<T>(data: T): unknown;
  /** Deserialize data from transport */
  deserialize<T>(data: unknown): T;
}

// ============================================================================
// Worker Factory
// ============================================================================

/**
 * Factory for creating worker instances.
 * Enables dependency injection support.
 */
export interface WorkerFactory {
  /** Create a worker instance from metadata */
  create<T>(metadata: WorkerMetadata): T;
}

// ============================================================================
// Execution Adapter
// ============================================================================

/**
 * Features that an adapter may support.
 */
export type AdapterFeature =
  | 'progress'
  | 'retry'
  | 'delay'
  | 'priority'
  | 'scheduling'
  | 'events'
  | 'idempotency';

/**
 * Configuration passed to adapters during initialization.
 */
export interface AdapterConfig {
  /** Worker registry reference */
  registry: unknown; // WorkerRegistry (circular reference avoided)
  /** Worker factory for instantiation */
  factory: WorkerFactory;
  /** Serializer for data transport */
  serializer: Serializer;
  /** Logger instance */
  logger: Logger;
  /** Middleware pipeline reference */
  middleware: unknown; // MiddlewarePipeline (circular reference avoided)
  /** Additional adapter-specific configuration */
  [key: string]: unknown;
}

/**
 * Interface for execution adapters.
 * Adapters handle the mechanics of job execution for a specific strategy.
 */
export interface ExecutionAdapter {
  /** Adapter name (MUST equal the ExecutionStrategy it implements) */
  readonly name: string;

  // Lifecycle
  /** Initialize the adapter */
  initialize(config: AdapterConfig): Promise<void>;
  /** Graceful shutdown */
  shutdown(): Promise<void>;
  /** Stop accepting new jobs */
  stopAccepting?(): void;
  /** Get count of in-flight executions */
  getActiveExecutionCount?(): number;
  /** Resolves when no active executions */
  whenIdle?(): Promise<void>;

  // Worker registration
  /** Register a worker with this adapter */
  register(metadata: WorkerMetadata): Promise<void>;

  // Job dispatch
  /**
   * Dispatch a job for execution.
   * Middleware owns execution logic, adapter owns scheduling mechanics.
   */
  dispatch<TResult>(
    workerName: string,
    data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>>;

  // Feature detection
  /** Check if adapter supports a feature */
  supports(feature: AdapterFeature): boolean;
}

// ============================================================================
// Middleware
// ============================================================================

/**
 * Context passed to middleware functions.
 * Extends ExecutionContext with additional middleware-specific fields.
 */
export interface MiddlewareContext extends ExecutionContext {
  /** Job input data */
  data: unknown;
  /** Worker instance */
  worker: unknown; // BaseWorker (circular reference avoided)
  /** Adapter handling this execution */
  adapter: ExecutionAdapter;
}

/**
 * Middleware function signature.
 * Follows the onion/compose pattern.
 *
 * @example
 * ```typescript
 * // Simple logging middleware
 * const loggingMiddleware: JobMiddleware = async (ctx, next) => {
 *   const start = Date.now();
 *   ctx.log.info({ worker: ctx.workerName }, 'Job started');
 *
 *   try {
 *     const result = await next();
 *     ctx.log.info({ duration: Date.now() - start }, 'Job completed');
 *     return result;
 *   } catch (error) {
 *     ctx.log.error({ error, duration: Date.now() - start }, 'Job failed');
 *     throw error;
 *   }
 * };
 *
 * // Rate limiting middleware
 * const rateLimitMiddleware: JobMiddleware = async (ctx, next) => {
 *   await checkRateLimit(ctx.workerName);
 *   return next();
 * };
 *
 * // Register middleware
 * runner.useMiddleware(loggingMiddleware);
 * runner.useMiddleware(rateLimitMiddleware);
 * ```
 */
export type JobMiddleware = (
  ctx: MiddlewareContext,
  next: () => Promise<ExecutionResult>
) => Promise<ExecutionResult>;

// ============================================================================
// JobRunner Configuration
// ============================================================================

/**
 * Discovery configuration for auto-discovering workers.
 */
export interface DiscoveryConfig {
  /** Glob patterns for worker files */
  paths: string[];
  /** File pattern (default: '*Worker.ts') */
  pattern?: string;
  /** Load all workers at startup (default: false) */
  eager?: boolean;
}

/**
 * Configuration for JobRunner.
 *
 * @example
 * ```typescript
 * const runner = new JobRunner({
 *   // Explicit worker registration (bundler-safe)
 *   workers: [EmailWorker, NotificationWorker],
 *
 *   // Auto-discovery (best-effort, may fail in bundled environments)
 *   discovery: {
 *     paths: ['./workers/**\/*.ts'],
 *     pattern: '*Worker.ts',
 *     eager: true,
 *   },
 *
 *   // Default execution strategy
 *   defaultStrategy: 'memory',
 *
 *   // Custom middleware
 *   middleware: [rateLimitMiddleware, metricsMiddleware],
 *
 *   // Logger instance (pino, winston, etc.)
 *   logger: pino(),
 *
 *   // Custom serializer for complex types
 *   serializer: new SuperJSONSerializer(superjson),
 *
 *   // Custom worker factory for DI
 *   factory: new ContainerWorkerFactory(container),
 * });
 * ```
 */
export interface JobRunnerConfig {
  /** Explicit worker registration (bundler-safe) */
  workers?: (new (...args: unknown[]) => unknown)[];
  /** Auto-discovery configuration */
  discovery?: DiscoveryConfig;
  /** Worker factory for DI */
  factory?: WorkerFactory;
  /** Serializer for data transport */
  serializer?: Serializer;
  /** Default execution strategy */
  defaultStrategy?: ExecutionStrategy;
  /** Middleware pipeline */
  middleware?: JobMiddleware[];
  /** Logger instance */
  logger?: Logger;
  /** Create child logger for execution context */
  createChildLogger?: (context: ExecutionContext) => Logger;
}

// ============================================================================
// Shutdown
// ============================================================================

/**
 * Options for graceful shutdown.
 */
export interface ShutdownOptions {
  /** Maximum wait time in milliseconds (default: 30000) */
  timeout?: number;
  /** Time to wait for in-flight jobs (default: timeout) */
  drainTimeout?: number;
  /** Skip graceful shutdown (default: false) */
  force?: boolean;
}

/**
 * Result of shutdown operation.
 */
export interface ShutdownResult {
  /** Whether shutdown completed successfully */
  success: boolean;
  /** Number of jobs still running after shutdown */
  activeJobsRemaining: number;
  /** Results from each adapter's shutdown */
  adapterResults: PromiseSettledResult<unknown>[];
}

// ============================================================================
// Events
// ============================================================================

/**
 * Event emitted when a job is queued.
 */
export interface JobQueuedEvent {
  /** Job ID */
  jobId: string;
  /** Worker name */
  workerName: string;
  /** Execution strategy */
  strategy: ExecutionStrategy;
  /** Event timestamp */
  timestamp: Date;
  /** Trace context */
  trace: TraceContext;
}

/**
 * Event emitted when job execution starts.
 */
export interface JobStartedEvent {
  /** Execution ID */
  executionId: string;
  /** Worker name */
  workerName: string;
  /** Execution strategy */
  strategy: ExecutionStrategy;
  /** Event timestamp */
  timestamp: Date;
  /** Trace context */
  trace: TraceContext;
}

/**
 * Event emitted when job execution completes successfully.
 */
export interface JobCompletedEvent extends JobStartedEvent {
  /** Execution duration in milliseconds */
  duration: number;
  /** Execution result */
  result?: unknown;
}

/**
 * Event emitted when job execution fails.
 */
export interface JobFailedEvent extends JobStartedEvent {
  /** Execution duration in milliseconds */
  duration: number;
  /** Error that caused the failure */
  error: Error;
  /** Attempt number */
  attemptNumber: number;
  /** Whether the job will be retried */
  willRetry: boolean;
}

/**
 * Event emitted when a job becomes stalled.
 */
export interface JobStalledEvent {
  /** Execution ID */
  executionId: string;
  /** Worker name */
  workerName: string;
  /** Execution strategy */
  strategy: ExecutionStrategy;
  /** When the job became stalled */
  stalledAt: Date;
}

/**
 * All events emitted by JobRunner.
 */
export interface JobRunnerEvents {
  'job:queued': JobQueuedEvent;
  'job:started': JobStartedEvent;
  'job:completed': JobCompletedEvent;
  'job:failed': JobFailedEvent;
  'job:stalled': JobStalledEvent;
  'worker:registered': { name: string; strategies: ExecutionStrategy[] };
  'adapter:initialized': { name: string };
  'shutdown:started': { timeout: number };
  'shutdown:completed': ShutdownResult;
}
