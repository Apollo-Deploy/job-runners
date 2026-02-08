import { ExecutionAdapter, AdapterConfig, Logger, Serializer, WorkerFactory, WorkerMetadata, ExecutionResult, ExecutionOptions, AdapterFeature } from '../types.cjs';
import { MiddlewarePipeline } from '../middleware/Pipeline.cjs';
import '../base/BaseWorker.cjs';

/**
 * BaseAdapter - Abstract base class for execution adapters
 *
 * Provides common functionality shared across all adapters:
 * - Lifecycle management (initialization, shutdown, idle tracking)
 * - Accepting state management
 * - Active execution counting
 * - Idle promise handling
 *
 * @packageDocumentation
 */

/**
 * Abstract base class for execution adapters.
 *
 * Provides common functionality:
 * - Lifecycle management (initialization, shutdown)
 * - Accepting state management
 * - Active execution counting with idle tracking
 * - Access to shared dependencies (logger, serializer, factory, middleware)
 *
 * @example
 * ```typescript
 * class MyAdapter extends BaseAdapter {
 *   readonly name = 'my-adapter' as const;
 *
 *   async register(metadata: WorkerMetadata): Promise<void> {
 *     // Register worker
 *   }
 *
 *   async dispatch<TResult>(
 *     workerName: string,
 *     data: unknown,
 *     execute: () => Promise<ExecutionResult<TResult>>,
 *     options?: ExecutionOptions
 *   ): Promise<ExecutionResult<TResult>> {
 *     return this.withExecution(async () => {
 *       // Execute job
 *       return execute();
 *     });
 *   }
 *
 *   supports(feature: AdapterFeature): boolean {
 *     return feature === 'retry';
 *   }
 *
 *   protected async onInitialize(): Promise<void> {
 *     // Custom initialization
 *   }
 *
 *   protected async onShutdown(): Promise<void> {
 *     // Custom cleanup
 *   }
 * }
 * ```
 */
declare abstract class BaseAdapter implements ExecutionAdapter {
    /** Adapter name (must equal the ExecutionStrategy it implements) */
    abstract readonly name: string;
    /** Adapter configuration from JobRunner */
    protected adapterConfig?: AdapterConfig;
    /** Logger instance */
    protected logger?: Logger;
    /** Serializer for data transport */
    protected serializer?: Serializer;
    /** Worker factory for instantiation */
    protected factory?: WorkerFactory;
    /** Middleware pipeline */
    protected middlewarePipeline?: MiddlewarePipeline;
    /** Whether the adapter has been initialized */
    private _initialized;
    /** Whether the adapter is accepting new jobs */
    private _accepting;
    /** Current number of active executions */
    private _activeExecutions;
    /** Promise that resolves when adapter becomes idle */
    private _idlePromise?;
    private _idleResolve?;
    /**
     * Initialize the adapter.
     * Stores shared dependencies and calls onInitialize for custom setup.
     *
     * @param config - Adapter configuration from JobRunner
     */
    initialize(config: AdapterConfig): Promise<void>;
    /**
     * Graceful shutdown.
     * Waits for active executions and calls onShutdown for custom cleanup.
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
     * Check if adapter is initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if adapter is accepting new jobs.
     */
    isAccepting(): boolean;
    /**
     * Get the adapter configuration from JobRunner.
     */
    getAdapterConfig(): AdapterConfig | undefined;
    /**
     * Register a worker with this adapter.
     */
    abstract register(metadata: WorkerMetadata): Promise<void>;
    /**
     * Dispatch a job for execution.
     */
    abstract dispatch<TResult>(workerName: string, data: unknown, execute: () => Promise<ExecutionResult<TResult>>, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Check if adapter supports a feature.
     */
    abstract supports(feature: AdapterFeature): boolean;
    /**
     * Custom initialization logic.
     * Override in subclasses for adapter-specific setup.
     */
    protected onInitialize(): Promise<void>;
    /**
     * Custom shutdown logic.
     * Override in subclasses for adapter-specific cleanup.
     */
    protected onShutdown(): Promise<void>;
    /**
     * Execute a function with active execution tracking.
     * Automatically increments/decrements the active execution count
     * and handles idle promise resolution.
     *
     * @param fn - Function to execute
     * @returns Result of the function
     */
    protected withExecution<T>(fn: () => Promise<T>): Promise<T>;
    /**
     * Check if adapter is idle and resolve idle promise.
     */
    protected checkIdle(): void;
    /**
     * Assert that the adapter is initialized.
     * @throws Error if not initialized
     */
    protected assertInitialized(): void;
    /**
     * Assert that the adapter is accepting new jobs.
     * @throws Error if not accepting
     */
    protected assertAccepting(): void;
    /**
     * Sleep for a specified duration.
     * Zero-dependency implementation using Promise + setTimeout.
     */
    protected sleep(ms: number): Promise<void>;
}

export { BaseAdapter };
