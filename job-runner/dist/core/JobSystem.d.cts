import { JobRunnerConfig, ExecutionAdapter, JobMiddleware, WorkerMetadata, JobRunnerEvents, ExecutionOptions, ExecutionResult, ShutdownOptions, ShutdownResult } from '../types.cjs';
import { WorkerRegistry } from './WorkerRegistry.cjs';
import { EventListener } from './EventBus.cjs';
import '../errors.cjs';
import '../base/BaseWorker.cjs';
import './WorkerFactory.cjs';

/**
 * JobRunner - Main orchestrator for job execution
 *
 * The JobRunner is responsible for:
 * - Managing adapters and routing jobs to the correct execution strategy
 * - Worker registration and discovery
 * - Middleware pipeline orchestration
 * - Event emission for job lifecycle
 * - Graceful shutdown coordination
 *
 * @packageDocumentation
 */

/**
 * Main orchestrator for job execution.
 *
 * The JobRunner manages:
 * - Adapter registration and lifecycle
 * - Worker registration and discovery
 * - Middleware pipeline
 * - Job execution routing
 * - Event emission
 * - Graceful shutdown
 *
 * @example Basic Usage
 * ```typescript
 * import { JobRunner, MemoryAdapter, BaseWorker } from '@apollo-deploy/job-runner';
 *
 * // Define a worker
 * class EmailWorker extends BaseWorker<{ to: string }, { sent: boolean }> {
 *   static config = { name: 'email-send', memory: {} };
 *
 *   async execute(data: { to: string }) {
 *     return { sent: true };
 *   }
 * }
 *
 * // Create runner
 * const runner = new JobRunner({
 *   workers: [EmailWorker],
 *   defaultStrategy: 'memory',
 * });
 *
 * // Add adapters
 * runner.use(new MemoryAdapter());
 *
 * // Initialize
 * await runner.initialize();
 *
 * // Execute jobs
 * const result = await runner.execute('email-send', { to: 'user@example.com' });
 * console.log(result.status); // 'completed'
 *
 * // Shutdown
 * await runner.shutdown();
 * ```
 *
 * @example With Multiple Adapters
 * ```typescript
 * import { JobRunner, MemoryAdapter } from '@apollo-deploy/job-runner';
 * import { BullMQAdapter } from '@apollo-deploy/job-runner-bullmq';
 *
 * const runner = new JobRunner({
 *   workers: [EmailWorker, ReportWorker],
 *   defaultStrategy: 'queue',
 * });
 *
 * runner.use(new MemoryAdapter());
 * runner.use(new BullMQAdapter({ connection: { host: 'localhost' } }));
 *
 * await runner.initialize();
 *
 * // Uses default strategy (queue)
 * await runner.execute('email-send', data);
 *
 * // Force specific strategy
 * await runner.execute('email-send', data, { strategy: 'memory' });
 *
 * // Force specific adapter
 * await runner.executeWith('memory', 'email-send', data);
 * ```
 *
 * @example Event Handling
 * ```typescript
 * runner.on('job:started', (event) => {
 *   metrics.increment('job.started', { worker: event.workerName });
 * });
 *
 * runner.on('job:completed', (event) => {
 *   metrics.histogram('job.duration', event.duration);
 * });
 *
 * runner.on('job:failed', (event) => {
 *   if (!event.willRetry) {
 *     alerting.send(`Job ${event.workerName} failed`, event.error);
 *   }
 * });
 * ```
 */
declare class JobRunner {
    /** Registered adapters by name */
    private readonly adapters;
    /** Worker registry */
    private readonly registry;
    /** Worker factory for instantiation */
    private readonly factory;
    /** Middleware pipeline */
    private readonly middleware;
    /** Event bus for lifecycle events */
    private readonly eventBus;
    /** Serializer for data transport */
    private readonly serializer;
    /** Logger instance */
    private readonly logger;
    /** Configuration */
    private readonly config;
    /** Whether the runner has been initialized */
    private _initialized;
    /** Whether the runner is accepting new jobs */
    private _accepting;
    /**
     * Create a new JobRunner.
     *
     * @param config - JobRunner configuration
     */
    constructor(config?: JobRunnerConfig);
    /**
     * Register an adapter with the JobRunner.
     *
     * @param adapter - Adapter to register
     * @returns this for chaining
     * @throws ConfigurationError if adapter with same name already registered
     */
    use(adapter: ExecutionAdapter): this;
    /**
     * Get an adapter by name.
     *
     * @param name - Adapter name
     * @returns Adapter or undefined if not found
     */
    getAdapter(name: string): ExecutionAdapter | undefined;
    /**
     * Get all registered adapter names.
     *
     * @returns Array of adapter names
     */
    getAdapters(): string[];
    /**
     * Add middleware to the pipeline.
     *
     * @param fn - Middleware function
     * @returns this for chaining
     */
    useMiddleware(fn: JobMiddleware): this;
    /**
     * Get all registered workers.
     *
     * @returns Array of worker metadata
     */
    getWorkers(): WorkerMetadata[];
    /**
     * Get the worker registry.
     *
     * @returns Worker registry instance
     */
    getRegistry(): WorkerRegistry;
    /**
     * Check if the runner has been initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if the runner is accepting new jobs.
     */
    isAccepting(): boolean;
    /**
     * Get the total count of active executions across all adapters.
     */
    getActiveExecutionCount(): number;
    /**
     * Subscribe to a JobRunner event.
     *
     * @param event - Event name
     * @param listener - Event listener
     * @returns Unsubscribe function
     */
    on<K extends keyof JobRunnerEvents>(event: K, listener: EventListener<JobRunnerEvents[K]>): () => void;
    /**
     * Unsubscribe from a JobRunner event.
     *
     * @param event - Event name
     * @param listener - Event listener
     * @returns True if listener was removed
     */
    off<K extends keyof JobRunnerEvents>(event: K, listener: EventListener<JobRunnerEvents[K]>): boolean;
    /**
     * Subscribe to a JobRunner event for a single emission.
     *
     * @param event - Event name
     * @param listener - Event listener
     * @returns Unsubscribe function
     */
    once<K extends keyof JobRunnerEvents>(event: K, listener: EventListener<JobRunnerEvents[K]>): () => void;
    /**
     * Initialize the JobRunner.
     *
     * This method:
     * 1. Validates the worker registry
     * 2. Initializes all adapters
     * 3. Registers workers with eligible adapters
     *
     * @throws ConfigurationError if validation fails
     */
    initialize(): Promise<void>;
    /**
     * Resolve the execution strategy for a job.
     *
     * Priority:
     * 1. Explicit strategy in options
     * 2. Runner default strategy
     * 3. First eligible strategy from worker config
     */
    private resolveStrategy;
    /**
     * Execute a job.
     *
     * @param workerName - Name of the worker to execute
     * @param data - Job input data
     * @param options - Execution options
     * @returns Execution result
     * @throws WorkerNotFoundError if worker is not registered
     * @throws AdapterNotFoundError if no adapter for the resolved strategy
     */
    execute<TData = unknown, TResult = unknown>(workerName: string, data: TData, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Execute a job with a specific adapter.
     *
     * @param adapterName - Name of the adapter to use
     * @param workerName - Name of the worker to execute
     * @param data - Job input data
     * @param options - Execution options
     * @returns Execution result
     */
    executeWith<TData = unknown, TResult = unknown>(adapterName: string, workerName: string, data: TData, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Internal method to execute a job with a specific adapter.
     */
    private executeWithAdapter;
    /**
     * Gracefully shutdown the JobRunner.
     *
     * This method:
     * 1. Stops accepting new jobs
     * 2. Waits for in-flight jobs to complete (up to drainTimeout)
     * 3. Shuts down all adapters (with timeout)
     *
     * @param options - Shutdown options
     * @returns Shutdown result
     */
    shutdown(options?: ShutdownOptions): Promise<ShutdownResult>;
    /**
     * Sleep helper for timeouts.
     */
    private sleep;
}
/**
 * Create a new JobRunner instance.
 *
 * @param config - JobRunner configuration
 * @returns New JobRunner instance
 */
declare function createJobRunner(config?: JobRunnerConfig): JobRunner;

export { JobRunner, createJobRunner };
