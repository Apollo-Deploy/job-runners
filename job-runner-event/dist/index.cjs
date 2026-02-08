'use strict';

var jobRunner = require('@apollo-deploy/job-runner');

// src/EventAdapter.ts
var TopicEventBus = class {
  constructor() {
    this.listeners = /* @__PURE__ */ new Map();
  }
  /**
   * Subscribe to a topic.
   */
  subscribe(topic, listener) {
    if (!this.listeners.has(topic)) {
      this.listeners.set(topic, /* @__PURE__ */ new Set());
    }
    this.listeners.get(topic).add(listener);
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
  emit(topic, payload) {
    const topicListeners = this.listeners.get(topic);
    if (!topicListeners || topicListeners.size === 0) {
      return;
    }
    for (const listener of topicListeners) {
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
  listenerCount(topic) {
    return this.listeners.get(topic)?.size ?? 0;
  }
  /**
   * Get all topics with listeners.
   */
  getTopics() {
    return Array.from(this.listeners.keys());
  }
  /**
   * Remove all listeners.
   */
  clear() {
    this.listeners.clear();
  }
};
var EventAdapter = class {
  /**
   * Create a new EventAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config = {}) {
    /** Adapter name (must equal ExecutionStrategy) */
    this.name = "event";
    /** Internal event bus for topic-based pub/sub */
    this.eventBus = new TopicEventBus();
    /** Subscriptions by worker name */
    this.subscriptions = /* @__PURE__ */ new Map();
    /** Whether the adapter is accepting new events */
    this.accepting = true;
    /** Whether the adapter has been initialized */
    this.initialized = false;
    /** Active execution count */
    this.activeExecutions = 0;
    // ============================================================================
    // Private Methods
    // ============================================================================
    /** Pending execution functions by payload key */
    this.pendingExecutions = /* @__PURE__ */ new Map();
    this.config = {
      serializeData: config.serializeData ?? true
    };
  }
  /**
   * Initialize the adapter.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config) {
    this._adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware;
    this.initialized = true;
    this.accepting = true;
    this.logger?.debug({ adapter: this.name }, "EventAdapter initialized");
  }
  /**
   * Graceful shutdown.
   * Removes all event listeners and waits for active executions.
   */
  async shutdown() {
    this.accepting = false;
    for (const [workerName, subscription] of this.subscriptions) {
      this.logger?.debug(
        { adapter: this.name, worker: workerName, topic: subscription.topic },
        "Unsubscribing worker from topic"
      );
      subscription.unsubscribe();
    }
    this.subscriptions.clear();
    this.eventBus.clear();
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        "Waiting for active executions to complete"
      );
      await this.whenIdle();
    }
    this.initialized = false;
    this.logger?.debug({ adapter: this.name }, "EventAdapter shutdown complete");
  }
  /**
   * Stop accepting new events.
   */
  stopAccepting() {
    this.accepting = false;
  }
  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount() {
    return this.activeExecutions;
  }
  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle() {
    if (this.activeExecutions === 0) {
      return Promise.resolve();
    }
    if (!this.idlePromise) {
      this.idlePromise = new Promise((resolve) => {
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
  async register(metadata) {
    const eventConfig = metadata.config.event;
    if (!eventConfig?.topic) {
      throw new jobRunner.ConfigurationError(
        `Worker "${metadata.name}" is missing required event.topic configuration`,
        { workerName: metadata.name }
      );
    }
    const topic = eventConfig.topic;
    const unsubscribe = this.eventBus.subscribe(topic, (payload) => {
      if (payload.workerName === metadata.name) {
        this.handleEvent(metadata, payload);
      }
    });
    this.subscriptions.set(metadata.name, {
      metadata,
      topic,
      unsubscribe
    });
    this.logger?.debug(
      {
        adapter: this.name,
        worker: metadata.name,
        topic
      },
      "Worker registered with EventAdapter"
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
  async dispatch(workerName, data, execute, options) {
    if (!this.accepting) {
      throw new jobRunner.ConfigurationError(
        "EventAdapter is not accepting new events (shutting down)",
        { workerName }
      );
    }
    const subscription = this.subscriptions.get(workerName);
    if (!subscription) {
      throw new jobRunner.ConfigurationError(
        `Worker "${workerName}" is not registered with EventAdapter`,
        { workerName }
      );
    }
    const serializedData = this.config.serializeData && this.serializer ? this.serializer.serialize(data) : data;
    const traceContext = options?.trace ?? jobRunner.generateTraceContext();
    const payload = {
      workerName,
      data: serializedData,
      options,
      trace: traceContext,
      timestamp: /* @__PURE__ */ new Date()
    };
    this.pendingExecutions.set(this.getPayloadKey(payload), execute);
    this.eventBus.emit(subscription.topic, payload);
    this.logger?.debug(
      {
        adapter: this.name,
        worker: workerName,
        topic: subscription.topic,
        traceId: traceContext.traceId,
        spanId: traceContext.spanId
      },
      "Event emitted with trace context"
    );
    return {
      status: "emitted"
    };
  }
  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature) {
    switch (feature) {
      case "events":
        return true;
      case "retry":
        return false;
      // Events are fire-and-forget
      case "idempotency":
        return false;
      // Each event is unique
      case "progress":
        return false;
      // No progress tracking
      case "delay":
        return false;
      // Events are immediate
      case "priority":
        return false;
      // No priority queue
      case "scheduling":
        return false;
      // Use CronAdapter for scheduling
      default:
        return false;
    }
  }
  /**
   * Generate a unique key for a payload.
   */
  getPayloadKey(payload) {
    return `${payload.workerName}:${payload.timestamp.getTime()}:${payload.trace?.traceId ?? "no-trace"}`;
  }
  /**
   * Handle an incoming event.
   * 
   * Trace context propagation:
   * - The trace field in payload contains the trace context from the dispatcher
   * - This trace context is preserved across event boundaries
   * - When handling, we extract and use this trace context for distributed tracing
   */
  async handleEvent(metadata, payload) {
    if (!this.accepting) {
      this.logger?.debug(
        { worker: metadata.name },
        "Ignoring event (adapter not accepting)"
      );
      return;
    }
    const traceContext = payload.trace ?? jobRunner.generateTraceContext();
    this.activeExecutions++;
    try {
      const data = this.config.serializeData && this.serializer ? this.serializer.deserialize(payload.data) : payload.data;
      const payloadKey = this.getPayloadKey(payload);
      const execute = this.pendingExecutions.get(payloadKey);
      this.pendingExecutions.delete(payloadKey);
      if (execute) {
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            traceId: traceContext.traceId,
            spanId: traceContext.spanId
          },
          "Handling event with trace context (same process)"
        );
        const result = await execute();
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            status: result.status
          },
          "Event handled via dispatch execute function"
        );
      } else {
        this.logger?.debug(
          {
            adapter: this.name,
            worker: metadata.name,
            traceId: traceContext.traceId,
            spanId: traceContext.spanId
          },
          "Handling event with trace context (external trigger)"
        );
        await this.executeWorker(metadata, data, payload);
      }
    } catch (error) {
      this.logger?.error(
        {
          adapter: this.name,
          worker: metadata.name,
          error: error instanceof Error ? error.message : String(error)
        },
        "Event handling failed"
      );
    } finally {
      this.activeExecutions--;
      this.checkIdle();
    }
  }
  /**
   * Execute a worker through the middleware pipeline.
   * Used for externally triggered events (not via dispatch).
   */
  async executeWorker(metadata, data, payload) {
    const trace = payload.trace ?? jobRunner.generateTraceContext();
    this.logger?.info(
      {
        adapter: this.name,
        worker: metadata.name,
        traceId: trace.traceId
      },
      "Starting event-triggered execution"
    );
    if (!this.factory || !this.middlewarePipeline) {
      throw new jobRunner.ConfigurationError("EventAdapter not properly initialized");
    }
    const result = await jobRunner.executePipeline({
      metadata,
      data,
      strategy: "event",
      adapter: this,
      middleware: this.middlewarePipeline,
      factory: this.factory,
      logger: this.logger,
      trace
    });
    this.logger?.info(
      {
        adapter: this.name,
        worker: metadata.name,
        executionId: result.context.executionId,
        status: result.status,
        duration: result.duration
      },
      "Event-triggered execution completed"
    );
  }
  /**
   * Check if adapter is idle and resolve idle promise.
   */
  checkIdle() {
    if (this.activeExecutions === 0 && this.idleResolve) {
      this.idleResolve();
      this.idlePromise = void 0;
      this.idleResolve = void 0;
    }
  }
  // ============================================================================
  // Getters for testing
  // ============================================================================
  /**
   * Get the current configuration.
   */
  getConfig() {
    return { ...this.config };
  }
  /**
   * Check if adapter is initialized.
   */
  isInitialized() {
    return this.initialized;
  }
  /**
   * Check if adapter is accepting new events.
   */
  isAccepting() {
    return this.accepting;
  }
  /**
   * Get the number of registered workers.
   */
  getSubscriptionCount() {
    return this.subscriptions.size;
  }
  /**
   * Get subscription info by worker name.
   */
  getSubscription(workerName) {
    const subscription = this.subscriptions.get(workerName);
    if (!subscription) return void 0;
    return { topic: subscription.topic };
  }
  /**
   * Get all topics with listeners.
   */
  getTopics() {
    return this.eventBus.getTopics();
  }
  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig() {
    return this._adapterConfig;
  }
  /**
   * Emit an event directly to a topic (for testing).
   * This bypasses the dispatch method and triggers workers directly.
   *
   * @internal
   */
  async _emitForTesting(topic, data) {
    for (const [workerName, subscription] of this.subscriptions) {
      if (subscription.topic === topic) {
        const payload = {
          workerName,
          data,
          trace: jobRunner.generateTraceContext(),
          timestamp: /* @__PURE__ */ new Date()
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
  async _emitWithTraceForTesting(topic, data, trace) {
    for (const [workerName, subscription] of this.subscriptions) {
      if (subscription.topic === topic) {
        const payload = {
          workerName,
          data,
          trace,
          timestamp: /* @__PURE__ */ new Date()
        };
        this.eventBus.emit(topic, payload);
      }
    }
  }
};
function createEventAdapter(config) {
  return new EventAdapter(config);
}

exports.EventAdapter = EventAdapter;
exports.createEventAdapter = createEventAdapter;
//# sourceMappingURL=index.cjs.map
//# sourceMappingURL=index.cjs.map