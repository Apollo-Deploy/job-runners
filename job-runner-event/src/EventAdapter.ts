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

import type {
  ExecutionAdapter,
  AdapterConfig,
  AdapterFeature,
  WorkerMetadata,
  ExecutionOptions,
  ExecutionResult,
  Logger,
  TraceContext,
  Serializer,
  WorkerFactory,
  MiddlewarePipelineType,
} from '@apollo-deploy/job-runner';
import {
  ConfigurationError,
  generateTraceContext,
  executePipeline,
} from '@apollo-deploy/job-runner';

/**
 * Configuration options for EventAdapter.
 */
export interface EventAdapterConfig {
  /** Whether to serialize event data (default: true) */
  serializeData?: boolean;
}

/**
 * Internal event payload structure.
 */
interface EventPayload<TData = unknown> {
  /** Worker name that should handle this event */
  workerName: string;
  /** Event data (serialized if configured) */
  data: TData;
  /** Execution options */
  options?: ExecutionOptions;
  /** Trace context for distributed tracing */
  trace?: TraceContext;
  /** Timestamp when event was emitted */
  timestamp: Date;
}

/**
 * Subscription entry for a worker.
 */
interface Subscription {
  /** Worker metadata */
  metadata: WorkerMetadata;
  /** Event topic */
  topic: string;
  /** Unsubscribe function */
  unsubscribe: () => void;
}

/**
 * Internal event bus for topic-based pub/sub.
 * This is a simple implementation that doesn't depend on the JobRunner's EventBus.
 */
class TopicEventBus {
  private listeners = new Map<string, Set<(payload: EventPayload) => void>>();

  /**
   * Subscribe to a topic.
   */
  subscribe(topic: string, listener: (payload: EventPayload) => void): () => void {
    if (!this.listeners.has(topic)) {
      this.listeners.set(topic, new Set());
    }
    this.listeners.get(topic)!.add(listener);

    // Return unsubscribe function
    return () => {
      const topicListeners = this.listeners.get(topic);
      if (topicListeners) {
        topicListeners.delete(listener);
        if (topicListeners.size === 0) {
          this.listeners.delete(topic);
        }
      }
    };
  }

  /**
   * Emit an event to a topic.
   */
  emit(topic: string, payload: EventPayload): void {
    const topicListeners = this.listeners.get(topic);
    if (!topicListeners || topicListeners.size === 0) {
      return;
    }

    for (const listener of topicListeners) {
      // Execute listeners asynchronously to avoid blocking
      queueMicrotask(() => {
        try {
          listener(payload);
        } catch (error) {
          console.error(`Error in event listener for topic '${topic}':`, error);
        }
      });
    }
  }

  /**
   * Get the number of listeners for a topic.
   */
  listenerCount(topic: string): number {
    return this.listeners.get(topic)?.size ?? 0;
  }

  /**
   * Get all topics with listeners.
   */
  getTopics(): string[] {
    return Array.from(this.listeners.keys());
  }

  /**
   * Remove all listeners.
   */
  clear(): void {
    this.listeners.clear();
  }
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
export class EventAdapter implements ExecutionAdapter {
  /** Adapter name (must equal ExecutionStrategy) */
  readonly name = 'event' as const;

  /** Adapter configuration */
  private config: Required<EventAdapterConfig>;

  /** Adapter dependencies from JobRunner */
  private _adapterConfig?: AdapterConfig;

  /** Logger instance */
  private logger?: Logger;

  /** Serializer for event data */
  private serializer?: Serializer;

  /** Internal event bus for topic-based pub/sub */
  private readonly eventBus = new TopicEventBus();

  /** Subscriptions by worker name */
  private readonly subscriptions = new Map<string, Subscription>();

  /** Whether the adapter is accepting new events */
  private accepting = true;

  /** Whether the adapter has been initialized */
  private initialized = false;

  /** Active execution count */
  private activeExecutions = 0;

  /** Promise that resolves when adapter becomes idle */
  private idlePromise?: Promise<void>;
  private idleResolve?: () => void;

  /** Worker factory for instantiation */
  private factory?: WorkerFactory;

  /** Middleware pipeline */
  private middlewarePipeline?: MiddlewarePipelineType;

  /**
   * Create a new EventAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config: EventAdapterConfig = {}) {
    this.config = {
      serializeData: config.serializeData ?? true,
    };
  }

  /**
   * Initialize the adapter.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config: AdapterConfig): Promise<void> {
    this._adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware as MiddlewarePipelineType;

    this.initialized = true;
    this.accepting = true;

    this.logger?.debug({ adapter: this.name }, 'EventAdapter initialized');
  }

  /**
   * Graceful shutdown.
   * Removes all event listeners and waits for active executions.
   */
  async shutdown(): Promise<void> {
    this.accepting = false;

    // Unsubscribe all workers
    for (const [workerName, subscription] of this.subscriptions) {
      this.logger?.debug(
        { adapter: this.name, worker: workerName, topic: subscription.topic },
        'Unsubscribing worker from topic'
      );
      subscription.unsubscribe();
    }
    this.subscriptions.clear();

    // Clear the event bus
    this.eventBus.clear();

    // Wait for active executions to complete
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        'Waiting for active executions to complete'
      );
      await this.whenIdle();
    }

    this.initialized = false;

    this.logger?.debug({ adapter: this.name }, 'EventAdapter shutdown complete');
  }

  /**
   * Stop accepting new events.
   */
  stopAccepting(): void {
    this.accepting = false;
  }

  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount(): number {
    return this.activeExecutions;
  }

  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle(): Promise<void> {
    if (this.activeExecutions === 0) {
      return Promise.resolve();
    }

    if (!this.idlePromise) {
      this.idlePromise = new Promise<void>((resolve) => {
        this.idleResolve = resolve;
      });
    }

    return this.idlePromise;
  }

  /**
   * Register a worker with this adapter.
   * Subscribes the worker to its configured event topic.
   *
   * @param metadata - Worker metadata
   */
  async register(metadata: WorkerMetadata): Promise<void> {
    const eventConfig = metadata.config.event;
    if (!eventConfig?.topic) {
      throw new ConfigurationError(
        `Worker "${metadata.name}" is missing required event.topic configuration`,
        { workerName: metadata.name }
      );
    }

    const topic = eventConfig.topic;

    // Subscribe to the topic
    const unsubscribe = this.eventBus.subscribe(topic, (payload) => {
      // Only handle events for this specific worker
      if (payload.workerName === metadata.name) {
        this.handleEvent(metadata, payload);
      }
    });

    // Store the subscription
    this.subscriptions.set(metadata.name, {
      metadata,
      topic,
      unsubscribe,
    });

    this.logger?.debug(
      {
        adapter: this.name,
        worker: metadata.name,
        topic,
      },
      'Worker registered with EventAdapter'
    );
  }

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
  async dispatch<TResult>(
    workerName: string,
    data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    // Check if accepting new events
    if (!this.accepting) {
      throw new ConfigurationError(
        'EventAdapter is not accepting new events (shutting down)',
        { workerName }
      );
    }

    // Get the subscription for this worker
    const subscription = this.subscriptions.get(workerName);
    if (!subscription) {
      throw new ConfigurationError(
        `Worker "${workerName}" is not registered with EventAdapter`,
        { workerName }
      );
    }

    // Serialize data if configured
    const serializedData = this.config.serializeData && this.serializer
      ? this.serializer.serialize(data)
      : data;

    // Ensure trace context is available for propagation
    const traceContext = options?.trace ?? generateTraceContext();

    // Create event payload with trace context for distributed tracing
    const payload: EventPayload = {
      workerName,
      data: serializedData,
      options,
      trace: traceContext,
      timestamp: new Date(),
    };

    // Store the execute function for this event
    // We need to call it when the event is handled
    this.pendingExecutions.set(this.getPayloadKey(payload), execute);

    // Emit the event to the topic
    this.eventBus.emit(subscription.topic, payload);

    this.logger?.debug(
      {
        adapter: this.name,
        worker: workerName,
        topic: subscription.topic,
        traceId: traceContext.traceId,
        spanId: traceContext.spanId,
      },
      'Event emitted with trace context'
    );

    // Return immediately with 'emitted' status
    return {
      status: 'emitted',
    } as ExecutionResult<TResult>;
  }

  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature: AdapterFeature): boolean {
    switch (feature) {
      case 'events':
        return true;
      case 'retry':
        return false; // Events are fire-and-forget
      case 'idempotency':
        return false; // Each event is unique
      case 'progress':
        return false; // No progress tracking
      case 'delay':
        return false; // Events are immediate
      case 'priority':
        return false; // No priority queue
      case 'scheduling':
        return false; // Use CronAdapter for scheduling
      default:
        return false;
    }
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  /** Pending execution functions by payload key */
  private readonly pendingExecutions = new Map<string, () => Promise<ExecutionResult>>();

  /**
   * Generate a unique key for a payload.
   */
  private getPayloadKey(payload: EventPayload): string {
    return `${payload.workerName}:${payload.timestamp.getTime()}:${payload.trace?.traceId ?? 'no-trace'}`;
  }

  /**
   * Handle an incoming event.
   * 
   * Trace context propagation:
   * - The trace field in payload contains the trace context from the dispatcher
   * - This trace context is preserved across event boundaries
   * - When handling, we extract and use this trace context for distributed tracing
   */
  private async handleEvent(metadata: WorkerMetadata, payload: EventPayload): Promise<void> {
    if (!this.accepting) {
      this.logger?.debug(
        { worker: metadata.name },
        'Ignoring event (adapter not accepting)'
      );
      return;
    }

    // Extract trace context from payload for distributed tracing
    const traceContext = payload.trace ?? generateTraceContext();

    this.activeExecutions++;

    try {
      // Deserialize data if configured
      const data = this.config.serializeData && this.serializer
        ? this.serializer.deserialize(payload.data)
        : payload.data;

      // Get the pending execution function
      const payloadKey = this.getPayloadKey(payload);
      const execute = this.pendingExecutions.get(payloadKey);
      this.pendingExecutions.delete(payloadKey);

      if (execute) {
        // Use the provided execute function (middleware-wrapped)
        // The trace context is already embedded in the middleware context
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            traceId: traceContext.traceId,
            spanId: traceContext.spanId,
          },
          'Handling event with trace context (same process)'
        );
        
        const result = await execute();
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            status: result.status,
          },
          'Event handled via dispatch execute function'
        );
      } else {
        // No pending execution - this is an externally triggered event
        // Execute through the middleware pipeline
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            traceId: traceContext.traceId,
            spanId: traceContext.spanId,
          },
          'Handling event with trace context (external trigger)'
        );
        
        await this.executeWorker(metadata, data, payload);
      }
    } catch (error) {
      this.logger?.error(
        {
          adapter: this.name,
          worker: metadata.name,
          error: error instanceof Error ? error.message : String(error),
        },
        'Event handling failed'
      );
      // Events are fire-and-forget - errors are logged but not propagated
    } finally {
      this.activeExecutions--;
      this.checkIdle();
    }
  }

  /**
   * Execute a worker through the middleware pipeline.
   * Used for externally triggered events (not via dispatch).
   */
  private async executeWorker(
    metadata: WorkerMetadata,
    data: unknown,
    payload: EventPayload
  ): Promise<void> {
    // Extract trace context from payload
    const trace: TraceContext = payload.trace ?? generateTraceContext();

    this.logger?.info(
      {
        adapter: this.name,
        worker: metadata.name,
        traceId: trace.traceId,
      },
      'Starting event-triggered execution'
    );

    // Ensure we have the required dependencies
    if (!this.factory || !this.middlewarePipeline) {
      throw new ConfigurationError('EventAdapter not properly initialized');
    }

    // Execute through the unified pipeline
    const result = await executePipeline({
      metadata,
      data,
      strategy: 'event',
      adapter: this,
      middleware: this.middlewarePipeline,
      factory: this.factory,
      logger: this.logger,
      trace,
    });

    this.logger?.info(
      {
        adapter: this.name,
        worker: metadata.name,
        executionId: result.context.executionId,
        status: result.status,
        duration: result.duration,
      },
      'Event-triggered execution completed'
    );
  }

  /**
   * Check if adapter is idle and resolve idle promise.
   */
  private checkIdle(): void {
    if (this.activeExecutions === 0 && this.idleResolve) {
      this.idleResolve();
      this.idlePromise = undefined;
      this.idleResolve = undefined;
    }
  }

  // ============================================================================
  // Getters for testing
  // ============================================================================

  /**
   * Get the current configuration.
   */
  getConfig(): EventAdapterConfig {
    return { ...this.config };
  }

  /**
   * Check if adapter is initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Check if adapter is accepting new events.
   */
  isAccepting(): boolean {
    return this.accepting;
  }

  /**
   * Get the number of registered workers.
   */
  getSubscriptionCount(): number {
    return this.subscriptions.size;
  }

  /**
   * Get subscription info by worker name.
   */
  getSubscription(workerName: string): { topic: string } | undefined {
    const subscription = this.subscriptions.get(workerName);
    if (!subscription) return undefined;
    return { topic: subscription.topic };
  }

  /**
   * Get all topics with listeners.
   */
  getTopics(): string[] {
    return this.eventBus.getTopics();
  }

  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig(): AdapterConfig | undefined {
    return this._adapterConfig;
  }

  /**
   * Emit an event directly to a topic (for testing).
   * This bypasses the dispatch method and triggers workers directly.
   *
   * @internal
   */
  async _emitForTesting(topic: string, data: unknown): Promise<void> {
    // Find workers subscribed to this topic
    for (const [workerName, subscription] of this.subscriptions) {
      if (subscription.topic === topic) {
        const payload: EventPayload = {
          workerName,
          data,
          trace: generateTraceContext(),
          timestamp: new Date(),
        };
        this.eventBus.emit(topic, payload);
      }
    }
  }

  /**
   * Emit an event with a specific trace context (for testing trace propagation).
   * This bypasses the dispatch method and triggers workers directly.
   *
   * @param topic - Event topic
   * @param data - Event data
   * @param trace - Trace context to propagate
   * @internal
   */
  async _emitWithTraceForTesting(topic: string, data: unknown, trace: TraceContext): Promise<void> {
    // Find workers subscribed to this topic
    for (const [workerName, subscription] of this.subscriptions) {
      if (subscription.topic === topic) {
        const payload: EventPayload = {
          workerName,
          data,
          trace,
          timestamp: new Date(),
        };
        this.eventBus.emit(topic, payload);
      }
    }
  }
}

/**
 * Create a new EventAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New EventAdapter instance
 */
export function createEventAdapter(config?: EventAdapterConfig): EventAdapter {
  return new EventAdapter(config);
}
