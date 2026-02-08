import { ConnectionOptions, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { ExecutionAdapter, AdapterConfig, WorkerMetadata, ExecutionResult, ExecutionOptions, AdapterFeature, TraceContext } from '@apollo-deploy/job-runner';

/**
 * BullMQAdapter - Redis-backed queue execution adapter
 *
 * Implements the ExecutionAdapter interface for queue-based job execution.
 * Uses BullMQ for reliable job queuing with Redis persistence.
 *
 * Features:
 * - Async dispatch (returns jobId immediately)
 * - Configurable retry with backoff
 * - Progress tracking
 * - Delayed jobs
 * - Priority queues
 * - Idempotency via job IDs
 *
 * @packageDocumentation
 */

/**
 * Configuration options for BullMQAdapter.
 */
interface BullMQAdapterConfig {
    /** Redis connection (ioredis instance or connection options) */
    connection: Redis | ConnectionOptions;
    /** Default queue name (default: 'default') */
    defaultQueueName?: string;
    /** Queue prefix (default: 'job-runner') */
    prefix?: string;
    /** Default job options */
    defaultJobOptions?: {
        /** Maximum retry attempts (default: 3) */
        attempts?: number;
        /** Backoff configuration */
        backoff?: {
            type: 'fixed' | 'exponential';
            delay: number;
        };
        /** Remove completed jobs (default: true) */
        removeOnComplete?: boolean | number;
        /** Remove failed jobs (default: false) */
        removeOnFail?: boolean | number;
    };
    /** Default worker concurrency per queue (default: 5) */
    defaultConcurrency?: number;
}
/**
 * BullMQAdapter - Redis-backed queue execution.
 *
 * @example
 * ```typescript
 * import { BullMQAdapter } from '@apollo-deploy/job-runner-bullmq';
 * import Redis from 'ioredis';
 *
 * const connection = new Redis({ host: 'localhost', port: 6379 });
 * const adapter = new BullMQAdapter({ connection });
 *
 * await adapter.initialize(config);
 *
 * // Dispatch returns immediately with jobId
 * const result = await adapter.dispatch(
 *   'email-send',
 *   { to: 'user@example.com' },
 *   async () => ({ status: 'completed', result: { sent: true } })
 * );
 *
 * console.log(result.jobId); // 'job-123'
 * console.log(result.status); // 'queued'
 * ```
 */
declare class BullMQAdapter implements ExecutionAdapter {
    /** Adapter name (must equal ExecutionStrategy) */
    readonly name: "queue";
    /** Adapter configuration */
    private config;
    /** Adapter dependencies from JobRunner */
    private _adapterConfig?;
    /** Logger instance */
    private logger?;
    /** Serializer for data transport */
    private serializer?;
    /** BullMQ queues by name */
    private readonly queues;
    /** BullMQ workers by queue name */
    private readonly workers;
    /** Registered worker metadata */
    private readonly workerMetadata;
    /** Pending executions waiting for dispatch (for sync execution mode) */
    private readonly pendingExecutions;
    /** Whether the adapter is accepting new jobs */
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
    /** BullMQ module (dynamically imported) */
    private bullmq?;
    /**
     * Create a new BullMQAdapter.
     *
     * @param config - Adapter configuration
     */
    constructor(config: BullMQAdapterConfig);
    /**
     * Initialize the adapter.
     *
     * @param config - Adapter configuration from JobRunner
     */
    initialize(config: AdapterConfig): Promise<void>;
    /**
     * Graceful shutdown.
     * Closes all queues and workers.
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
     * Returns immediately with jobId and status 'queued'.
     * The actual execution happens asynchronously via the BullMQ worker.
     *
     * @param workerName - Name of the worker to execute
     * @param data - Job input data
     * @param execute - Middleware-wrapped execution function
     * @param options - Execution options
     * @returns Execution result with jobId and status 'queued'
     */
    dispatch<TResult>(workerName: string, data: unknown, execute: () => Promise<ExecutionResult<TResult>>, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Check if adapter supports a feature.
     *
     * @param feature - Feature to check
     * @returns True if supported
     */
    supports(feature: AdapterFeature): boolean;
    /**
     * Ensure a queue and worker exist for the given queue name.
     */
    private ensureQueueAndWorker;
    /**
     * Process a job from the queue.
     * This is called by the BullMQ worker when a job is ready to be processed.
     *
     * Trace context propagation:
     * - The _trace field in job.data contains the trace context from the dispatcher
     * - This trace context is preserved across process boundaries via Redis
     * - When processing, we extract and use this trace context for distributed tracing
     *
     * Cross-process execution:
     * - If the job was dispatched by this process, we use the stored execute function
     * - If the job was dispatched by another process, we reconstruct the execution
     *   using the middleware pipeline and worker factory
     */
    private processJob;
    /**
     * Build BullMQ job options from worker config and execution options.
     */
    private buildJobOptions;
    /**
     * Check if adapter is idle and resolve idle promise.
     */
    private checkIdle;
    /**
     * Get the current configuration.
     */
    getConfig(): BullMQAdapterConfig;
    /**
     * Check if adapter is initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if adapter is accepting new jobs.
     */
    isAccepting(): boolean;
    /**
     * Get the number of registered queues.
     */
    getQueueCount(): number;
    /**
     * Get the number of registered workers.
     */
    getWorkerCount(): number;
    /**
     * Get a queue by name.
     */
    getQueue(name: string): Queue | undefined;
    /**
     * Get a worker by queue name.
     */
    getWorker(queueName: string): Worker | undefined;
    /**
     * Get the adapter configuration from JobRunner.
     */
    getAdapterConfig(): AdapterConfig | undefined;
    /**
     * Get the trace context from a job by ID (for testing).
     *
     * @param queueName - Queue name
     * @param jobId - Job ID
     * @returns Trace context if found, undefined otherwise
     * @internal
     */
    getJobTraceContext(queueName: string, jobId: string): Promise<TraceContext | undefined>;
}
/**
 * Create a new BullMQAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New BullMQAdapter instance
 */
declare function createBullMQAdapter(config: BullMQAdapterConfig): BullMQAdapter;

export { BullMQAdapter, type BullMQAdapterConfig, createBullMQAdapter };
