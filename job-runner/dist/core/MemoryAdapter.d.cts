import { ExecutionAdapter, AdapterConfig, WorkerMetadata, ExecutionResult, ExecutionOptions, AdapterFeature } from '../types.cjs';

/**
 * MemoryAdapter - In-process execution adapter
 *
 * Reference implementation for the ExecutionAdapter interface.
 * Executes jobs synchronously in the same event loop with:
 * - Zero external dependencies
 * - Concurrency limiting via semaphore
 * - RetrySignal handling with synchronous delay
 * - Idempotency via in-memory Map with TTL
 *
 * @packageDocumentation
 */

/**
 * Configuration options for MemoryAdapter.
 */
interface MemoryAdapterConfig {
    /** Maximum concurrent executions (default: Infinity) */
    concurrency?: number;
    /** Default retry attempts (default: 3) */
    defaultAttempts?: number;
    /** Default retry delay in ms (default: 1000) */
    defaultRetryDelay?: number;
    /** Idempotency TTL in ms (default: 3600000 = 1 hour) */
    idempotencyTTL?: number;
}
/**
 * MemoryAdapter - In-process job execution.
 *
 * Features:
 * - Synchronous execution in the same event loop
 * - Zero external dependencies
 * - Concurrency limiting via semaphore pattern
 * - RetrySignal handling with synchronous delay
 * - Idempotency via in-memory Map with TTL
 *
 * @example Basic Usage
 * ```typescript
 * import { MemoryAdapter, JobRunner } from '@apollo-deploy/job-runner';
 *
 * const adapter = new MemoryAdapter({ concurrency: 5 });
 * const runner = new JobRunner({ workers: [MyWorker] });
 *
 * runner.use(adapter);
 * await runner.initialize();
 *
 * const result = await runner.execute('my-worker', { data: 'value' });
 * console.log(result.status); // 'completed'
 * console.log(result.result); // Worker's return value
 * ```
 *
 * @example With Idempotency
 * ```typescript
 * // First call executes the worker
 * const result1 = await runner.execute('my-worker', data, {
 *   idempotencyKey: 'unique-key-123',
 * });
 * console.log(result1.status); // 'completed'
 *
 * // Second call with same key returns cached result
 * const result2 = await runner.execute('my-worker', data, {
 *   idempotencyKey: 'unique-key-123',
 * });
 * console.log(result2.status); // 'deduplicated'
 * ```
 *
 * @example With Concurrency Limiting
 * ```typescript
 * const adapter = new MemoryAdapter({
 *   concurrency: 3,  // Max 3 concurrent executions
 * });
 *
 * // These will execute with max 3 at a time
 * await Promise.all([
 *   runner.execute('my-worker', data1),
 *   runner.execute('my-worker', data2),
 *   runner.execute('my-worker', data3),
 *   runner.execute('my-worker', data4), // Queued until slot available
 *   runner.execute('my-worker', data5), // Queued until slot available
 * ]);
 * ```
 */
declare class MemoryAdapter implements ExecutionAdapter {
    /** Adapter name (must equal ExecutionStrategy) */
    readonly name: "memory";
    /** Adapter configuration */
    private config;
    /** Adapter dependencies from JobRunner */
    private _adapterConfig?;
    /** Logger instance */
    private logger?;
    /** Registered workers */
    private readonly workers;
    /** Idempotency cache */
    private readonly idempotencyCache;
    /** Current number of active executions */
    private activeExecutions;
    /** Queue of pending executions (for concurrency limiting) */
    private readonly pendingQueue;
    /** Whether the adapter is accepting new jobs */
    private accepting;
    /** Whether the adapter has been initialized */
    private initialized;
    /** Promise that resolves when adapter becomes idle */
    private idlePromise?;
    private idleResolve?;
    /**
     * Create a new MemoryAdapter.
     *
     * @param config - Adapter configuration
     */
    constructor(config?: MemoryAdapterConfig);
    /**
     * Initialize the adapter.
     *
     * @param config - Adapter configuration from JobRunner
     */
    initialize(config: AdapterConfig): Promise<void>;
    /**
     * Graceful shutdown.
     * Waits for active executions to complete.
     */
    shutdown(): Promise<void>;
    /**
     * Stop accepting new jobs.
     */
    stopAccepting(): void;
    /**
     * Get count of in-flight executions.
     */
    getActiveExecutionCount(): number;
    /**
     * Returns a promise that resolves when no active executions.
     */
    whenIdle(): Promise<void>;
    /**
     * Register a worker with this adapter.
     *
     * @param metadata - Worker metadata
     */
    register(metadata: WorkerMetadata): Promise<void>;
    /**
     * Dispatch a job for execution.
     *
     * @param workerName - Name of the worker to execute
     * @param data - Job input data
     * @param execute - Middleware-wrapped execution function
     * @param options - Execution options
     * @returns Execution result
     */
    dispatch<TResult>(_workerName: string, _data: unknown, execute: () => Promise<ExecutionResult<TResult>>, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Check if adapter supports a feature.
     *
     * @param feature - Feature to check
     * @returns True if supported
     */
    supports(feature: AdapterFeature): boolean;
    /**
     * Execute with concurrency control.
     * Uses a semaphore pattern to limit concurrent executions.
     */
    private executeWithConcurrency;
    /**
     * Execute with retry handling.
     * Handles RetrySignal by delaying and retrying.
     */
    private executeWithRetry;
    /**
     * Process the pending queue.
     * Called after an execution completes to start the next queued job.
     */
    private processQueue;
    /**
     * Check if adapter is idle and resolve idle promise.
     */
    private checkIdle;
    /**
     * Check idempotency cache for a cached result.
     */
    private checkIdempotency;
    /**
     * Cache a result for idempotency.
     */
    private cacheResult;
    /**
     * Sleep for a specified duration.
     * Zero-dependency implementation using Promise + setTimeout.
     */
    private sleep;
    /**
     * Get the current configuration.
     */
    getConfig(): MemoryAdapterConfig;
    /**
     * Check if adapter is initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if adapter is accepting new jobs.
     */
    isAccepting(): boolean;
    /**
     * Get the number of pending executions in the queue.
     */
    getPendingCount(): number;
    /**
     * Get the idempotency cache size.
     */
    getIdempotencyCacheSize(): number;
    /**
     * Get the adapter configuration from JobRunner.
     */
    getAdapterConfig(): AdapterConfig | undefined;
}
/**
 * Create a new MemoryAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New MemoryAdapter instance
 */
declare function createMemoryAdapter(config?: MemoryAdapterConfig): MemoryAdapter;

export { MemoryAdapter, type MemoryAdapterConfig, createMemoryAdapter };
