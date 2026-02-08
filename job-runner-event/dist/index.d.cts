import { ExecutionAdapter, AdapterConfig, WorkerMetadata, ExecutionResult, ExecutionOptions, AdapterFeature, TraceContext } from '@apollo-deploy/job-runner';

/**
 * EventAdapter - Event-driven execution adapter
 *
 * Implements the ExecutionAdapter interface for event-driven job execution.
 * Workers subscribe to event topics and are automatically executed when
 * events are emitted to those topics.
 *
 * Features:
 * - Topic-based subscriptions
 * - Automatic worker execution on event emission
 * - Serialization support for event data
 * - Graceful shutdown with listener cleanup
 * - Zero external dependencies (uses built-in EventBus)
 *
 * @packageDocumentation
 */

/**
 * Configuration options for EventAdapter.
 */
interface EventAdapterConfig {
    /** Whether to serialize event data (default: true) */
    serializeData?: boolean;
}
/**
 * EventAdapter - Event-driven job execution.
 *
 * @example
 * ```typescript
 * import { EventAdapter } from '@apollo-deploy/job-runner-event';
 *
 * const adapter = new EventAdapter();
 * await adapter.initialize(config);
 *
 * // Workers are subscribed to topics during registration
 * // Events trigger worker execution automatically
 *
 * const result = await adapter.dispatch(
 *   'send-welcome-email',
 *   { userId: 'user-123', email: 'user@example.com' },
 *   async () => {
 *     // Middleware-wrapped execution
 *     return { status: 'emitted' };
 *   }
 * );
 * ```
 */
declare class EventAdapter implements ExecutionAdapter {
    /** Adapter name (must equal ExecutionStrategy) */
    readonly name: "event";
    /** Adapter configuration */
    private config;
    /** Adapter dependencies from JobRunner */
    private _adapterConfig?;
    /** Logger instance */
    private logger?;
    /** Serializer for event data */
    private serializer?;
    /** Internal event bus for topic-based pub/sub */
    private readonly eventBus;
    /** Subscriptions by worker name */
    private readonly subscriptions;
    /** Whether the adapter is accepting new events */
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
    /**
     * Create a new EventAdapter.
     *
     * @param config - Adapter configuration
     */
    constructor(config?: EventAdapterConfig);
    /**
     * Initialize the adapter.
     *
     * @param config - Adapter configuration from JobRunner
     */
    initialize(config: AdapterConfig): Promise<void>;
    /**
     * Graceful shutdown.
     * Removes all event listeners and waits for active executions.
     */
    shutdown(): Promise<void>;
    /**
     * Stop accepting new events.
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
     * Subscribes the worker to its configured event topic.
     *
     * @param metadata - Worker metadata
     */
    register(metadata: WorkerMetadata): Promise<void>;
    /**
     * Dispatch a job for execution.
     * Emits an event to the worker's topic.
     *
     * @param workerName - Name of the worker to execute
     * @param data - Event data
     * @param execute - Middleware-wrapped execution function
     * @param options - Execution options
     * @returns Execution result with status 'emitted'
     */
    dispatch<TResult>(workerName: string, data: unknown, execute: () => Promise<ExecutionResult<TResult>>, options?: ExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Check if adapter supports a feature.
     *
     * @param feature - Feature to check
     * @returns True if supported
     */
    supports(feature: AdapterFeature): boolean;
    /** Pending execution functions by payload key */
    private readonly pendingExecutions;
    /**
     * Generate a unique key for a payload.
     */
    private getPayloadKey;
    /**
     * Handle an incoming event.
     *
     * Trace context propagation:
     * - The trace field in payload contains the trace context from the dispatcher
     * - This trace context is preserved across event boundaries
     * - When handling, we extract and use this trace context for distributed tracing
     */
    private handleEvent;
    /**
     * Execute a worker through the middleware pipeline.
     * Used for externally triggered events (not via dispatch).
     */
    private executeWorker;
    /**
     * Check if adapter is idle and resolve idle promise.
     */
    private checkIdle;
    /**
     * Get the current configuration.
     */
    getConfig(): EventAdapterConfig;
    /**
     * Check if adapter is initialized.
     */
    isInitialized(): boolean;
    /**
     * Check if adapter is accepting new events.
     */
    isAccepting(): boolean;
    /**
     * Get the number of registered workers.
     */
    getSubscriptionCount(): number;
    /**
     * Get subscription info by worker name.
     */
    getSubscription(workerName: string): {
        topic: string;
    } | undefined;
    /**
     * Get all topics with listeners.
     */
    getTopics(): string[];
    /**
     * Get the adapter configuration from JobRunner.
     */
    getAdapterConfig(): AdapterConfig | undefined;
    /**
     * Emit an event directly to a topic (for testing).
     * This bypasses the dispatch method and triggers workers directly.
     *
     * @internal
     */
    _emitForTesting(topic: string, data: unknown): Promise<void>;
    /**
     * Emit an event with a specific trace context (for testing trace propagation).
     * This bypasses the dispatch method and triggers workers directly.
     *
     * @param topic - Event topic
     * @param data - Event data
     * @param trace - Trace context to propagate
     * @internal
     */
    _emitWithTraceForTesting(topic: string, data: unknown, trace: TraceContext): Promise<void>;
}
/**
 * Create a new EventAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New EventAdapter instance
 */
declare function createEventAdapter(config?: EventAdapterConfig): EventAdapter;

export { EventAdapter, type EventAdapterConfig, createEventAdapter };
