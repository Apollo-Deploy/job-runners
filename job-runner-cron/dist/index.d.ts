import { ExecutionAdapter, AdapterConfig, WorkerMetadata, ExecutionResult, ExecutionOptions, AdapterFeature } from '@apollo-deploy/job-runner';

/**
 * CronAdapter - Scheduled execution adapter
 *
 * Implements the ExecutionAdapter interface for cron-based job execution.
 * Uses node-cron for reliable cron scheduling.
 *
 * Features:
 * - Automatic scheduling based on cron expressions
 * - Timezone support
 * - Overlap prevention (skip if previous execution is running)
 * - Manual execution rejection (cron workers run on schedule only)
 *
 * @packageDocumentation
 */

/**
 * Configuration options for CronAdapter.
 */
interface CronAdapterConfig {
    /** Default timezone for cron schedules (default: 'UTC') */
    defaultTimezone?: string;
    /** Default overlap prevention setting (default: true) */
    defaultPreventOverlap?: boolean;
}
/**
 * CronAdapter - Scheduled job execution.
 *
 * @example
 * ```typescript
 * import { CronAdapter } from '@apollo-deploy/job-runner-cron';
 *
 * const adapter = new CronAdapter({
 *   defaultTimezone: 'America/New_York',
 * });
 *
 * await adapter.initialize(config);
 *
 * // Workers are scheduled automatically during registration
 * // Manual execution throws ConfigurationError
 * ```
 */
declare class CronAdapter implements ExecutionAdapter {
    /** Adapter name (must equal ExecutionStrategy) */
    readonly name: "cron";
    /** Adapter configuration */
    private config;
    /** Adapter dependencies from JobRunner */
    private _adapterConfig?;
    /** Logger instance */
    private logger?;
    /** Scheduled workers by name */
    private readonly scheduledWorkers;
    /** Whether the adapter is accepting new registrations */
    private accepting;
    /** Whether the adapter has been initialized */
    private initialized;
    /** Active execution count */
    private activeExecutions;
    /** Promise that resolves when adapter becomes idle */
    private idlePromise?;
    private idleResolve?;
    /** Worker factory for instantiation */
    private factory?;
    /** Middleware pipeline */
    private middlewarePipeline?;
    /** node-cron module (dynamically imported) */
    private cron?;
    /**
     * Create a new CronAdapter.
     *
     * @param config - Adapter configuration
     */
    constructor(config?: CronAdapterConfig);
    /**
     * Initialize the adapter.
     *
     * @param config - Adapter configuration from JobRunner
     */
    initialize(config: AdapterConfig): Promise<void>;
    /**
     * Graceful shutdown.
     * Stops all scheduled tasks and waits for active executions.
     */
    shutdown(): Promise<void>;
    /**
     * Stop accepting new registrations.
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
     * Parses the cron schedule and sets up the scheduled task.
     *
     * @param metadata - Worker metadata
     */
    register(metadata: WorkerMetadata): Promise<void>;
    /**
     * Dispatch a job for execution.
     *
     * IMPORTANT: Manual execution is NOT allowed for cron workers.
     * This method always throws a ConfigurationError.
     *
     * @param workerName - Name of the worker to execute
     * @throws ConfigurationError - Always throws, manual execution not allowed
     */
    dispatch<TResult>(workerName: string, _data: unknown, _execute: () => Promise<ExecutionResult<TResult>>, _options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Check if adapter supports a feature.
     *
     * @param feature - Feature to check
     * @returns True if supported
     */
    supports(feature: AdapterFeature): boolean;
    /**
     * Handle a scheduled tick (cron trigger).
     * This is called by node-cron when the schedule fires.
     */
    private onScheduledTick;
    /**
     * Execute a scheduled worker.
     */
    private executeScheduledWorker;
    /**
     * Check if adapter is idle and resolve idle promise.
     */
    private checkIdle;
    /**
     * Get the current configuration.
     */
    getConfig(): CronAdapterConfig;
    /**
     * Check if adapter is initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if adapter is accepting new registrations.
     */
    isAccepting(): boolean;
    /**
     * Get the number of scheduled workers.
     */
    getScheduledWorkerCount(): number;
    /**
     * Get scheduled worker info by name.
     */
    getScheduledWorker(name: string): {
        isRunning: boolean;
        skippedCount: number;
    } | undefined;
    /**
     * Get the adapter configuration from JobRunner.
     */
    getAdapterConfig(): AdapterConfig | undefined;
    /**
     * Manually trigger a scheduled worker (for testing only).
     * This bypasses the cron schedule and executes immediately.
     *
     * @internal
     */
    _triggerForTesting(workerName: string): Promise<void>;
}
/**
 * Create a new CronAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New CronAdapter instance
 */
declare function createCronAdapter(config?: CronAdapterConfig): CronAdapter;

export { CronAdapter, type CronAdapterConfig, createCronAdapter };
