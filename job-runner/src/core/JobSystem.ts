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

import type {
  ExecutionAdapter,
  ExecutionOptions,
  ExecutionResult,
  ExecutionStrategy,
  JobMiddleware,
  JobRunnerConfig,
  JobRunnerEvents,
  Logger,
  Serializer,
  ShutdownOptions,
  ShutdownResult,
  WorkerMetadata,
  WorkerFactory,
} from '../types.js';
import {
  AdapterNotFoundError,
  ConfigurationError,
  WorkerNotFoundError,
} from '../errors.js';
import { WorkerRegistry } from './WorkerRegistry.js';
import { DefaultWorkerFactory, type WorkerFactoryInterface } from './WorkerFactory.js';
import { MiddlewarePipeline, createMiddlewareContext } from '../middleware/Pipeline.js';
import { EventBus, type EventListener } from './EventBus.js';
import { createExecutionContext, generateTraceContext } from '../base/WorkerContext.js';
import { defaultSerializer } from './Serializer.js';
import { getDefaultMiddleware } from '../middleware/builtins.js';

// ============================================================================
// Default Logger
// ============================================================================

/**
 * No-op logger for when no logger is provided.
 */
const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// ============================================================================
// Strategy Eligibility
// ============================================================================

/**
 * Check if a worker is eligible for a specific adapter/strategy.
 *
 * A worker is eligible if:
 * 1. It has a config section for that strategy (e.g., worker.queue)
 * 2. The strategy is not explicitly disabled (enabled !== false)
 */
function isEligible(
  workerConfig: WorkerMetadata['config'],
  adapterName: string
): boolean {
  const strategyConfig = workerConfig[adapterName as keyof typeof workerConfig];

  // Rule 1: No config section = not eligible
  if (strategyConfig === undefined) return false;

  // Rule 2: Explicit enabled: false = not eligible
  if (
    typeof strategyConfig === 'object' &&
    strategyConfig !== null &&
    'enabled' in strategyConfig &&
    strategyConfig.enabled === false
  ) {
    return false;
  }

  // Rule 3: Config exists and enabled !== false = eligible
  return true;
}

/**
 * Get all eligible strategies for a worker.
 */
function getEligibleStrategies(
  workerConfig: WorkerMetadata['config']
): ExecutionStrategy[] {
  const strategies: ExecutionStrategy[] = [];
  const order: ExecutionStrategy[] = ['memory', 'queue', 'cron', 'event'];

  for (const strategy of order) {
    if (isEligible(workerConfig, strategy)) {
      strategies.push(strategy);
    }
  }

  return strategies;
}

// ============================================================================
// JobRunner Class
// ============================================================================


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
export class JobRunner {
  /** Registered adapters by name */
  private readonly adapters = new Map<string, ExecutionAdapter>();

  /** Worker registry */
  private readonly registry: WorkerRegistry;

  /** Worker factory for instantiation */
  private readonly factory: WorkerFactoryInterface;

  /** Middleware pipeline */
  private readonly middleware: MiddlewarePipeline;

  /** Event bus for lifecycle events */
  private readonly eventBus: EventBus;

  /** Serializer for data transport */
  private readonly serializer: Serializer;

  /** Logger instance */
  private readonly logger: Logger;

  /** Configuration */
  private readonly config: JobRunnerConfig;

  /** Whether the runner has been initialized */
  private _initialized = false;

  /** Whether the runner is accepting new jobs */
  private _accepting = true;

  /**
   * Create a new JobRunner.
   *
   * @param config - JobRunner configuration
   */
  constructor(config: JobRunnerConfig = {}) {
    this.config = config;
    this.logger = config.logger ?? noopLogger;
    this.serializer = config.serializer ?? defaultSerializer;
    this.factory = config.factory ?? new DefaultWorkerFactory();
    this.registry = new WorkerRegistry(this.factory);
    this.eventBus = new EventBus();

    // Initialize middleware pipeline with defaults + custom middleware
    const defaultMiddleware = getDefaultMiddleware();
    this.middleware = new MiddlewarePipeline([
      ...defaultMiddleware,
      ...(config.middleware ?? []),
    ]);

    // Register workers from config
    if (config.workers) {
      this.registry.registerAll(config.workers);
    }
  }

  // ============================================================================
  // Adapter Management
  // ============================================================================

  /**
   * Register an adapter with the JobRunner.
   *
   * @param adapter - Adapter to register
   * @returns this for chaining
   * @throws ConfigurationError if adapter with same name already registered
   */
  use(adapter: ExecutionAdapter): this {
    if (this._initialized) {
      throw new ConfigurationError(
        'Cannot add adapters after initialization. Call use() before initialize().',
        { adapterName: adapter.name }
      );
    }

    if (this.adapters.has(adapter.name)) {
      throw new ConfigurationError(
        `Adapter "${adapter.name}" is already registered`,
        { adapterName: adapter.name }
      );
    }

    this.adapters.set(adapter.name, adapter);
    this.logger.debug({ adapter: adapter.name }, 'Adapter registered');

    return this;
  }

  /**
   * Get an adapter by name.
   *
   * @param name - Adapter name
   * @returns Adapter or undefined if not found
   */
  getAdapter(name: string): ExecutionAdapter | undefined {
    return this.adapters.get(name);
  }

  /**
   * Get all registered adapter names.
   *
   * @returns Array of adapter names
   */
  getAdapters(): string[] {
    return Array.from(this.adapters.keys());
  }

  // ============================================================================
  // Middleware Management
  // ============================================================================

  /**
   * Add middleware to the pipeline.
   *
   * @param fn - Middleware function
   * @returns this for chaining
   */
  useMiddleware(fn: JobMiddleware): this {
    if (this._initialized) {
      throw new ConfigurationError(
        'Cannot add middleware after initialization. Call useMiddleware() before initialize().'
      );
    }

    this.middleware.use(fn);
    return this;
  }

  // ============================================================================
  // Worker Management
  // ============================================================================

  /**
   * Get all registered workers.
   *
   * @returns Array of worker metadata
   */
  getWorkers(): WorkerMetadata[] {
    return this.registry.all();
  }

  /**
   * Get the worker registry.
   *
   * @returns Worker registry instance
   */
  getRegistry(): WorkerRegistry {
    return this.registry;
  }

  // ============================================================================
  // State Inspection
  // ============================================================================

  /**
   * Check if the runner has been initialized.
   */
  isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Check if the runner is accepting new jobs.
   */
  isAccepting(): boolean {
    return this._accepting;
  }

  /**
   * Get the total count of active executions across all adapters.
   */
  getActiveExecutionCount(): number {
    let count = 0;
    for (const adapter of this.adapters.values()) {
      if (adapter.getActiveExecutionCount) {
        count += adapter.getActiveExecutionCount();
      }
    }
    return count;
  }

  // ============================================================================
  // Event Handling
  // ============================================================================

  /**
   * Subscribe to a JobRunner event.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns Unsubscribe function
   */
  on<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): () => void {
    return this.eventBus.on(event, listener);
  }

  /**
   * Unsubscribe from a JobRunner event.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns True if listener was removed
   */
  off<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): boolean {
    return this.eventBus.off(event, listener);
  }

  /**
   * Subscribe to a JobRunner event for a single emission.
   *
   * @param event - Event name
   * @param listener - Event listener
   * @returns Unsubscribe function
   */
  once<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): () => void {
    return this.eventBus.once(event, listener);
  }


  // ============================================================================
  // Initialization
  // ============================================================================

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
  async initialize(): Promise<void> {
    if (this._initialized) {
      this.logger.warn('JobRunner already initialized');
      return;
    }

    this.logger.debug('Initializing JobRunner');

    // Validate worker registry
    const validationErrors = this.registry.validate();
    if (validationErrors.length > 0) {
      throw new ConfigurationError(
        `Worker registry validation failed: ${validationErrors.map((e) => e.message).join('; ')}`,
        { errors: validationErrors.map((e) => e.message) }
      );
    }

    // Check that at least one adapter is registered
    if (this.adapters.size === 0) {
      throw new ConfigurationError(
        'No adapters registered. Call use() to add at least one adapter before initialize().'
      );
    }

    // Initialize all adapters
    const adapterConfig = {
      registry: this.registry,
      factory: this.factory as WorkerFactory,
      serializer: this.serializer,
      logger: this.logger,
      middleware: this.middleware,
    };

    for (const [name, adapter] of this.adapters) {
      this.logger.debug({ adapter: name }, 'Initializing adapter');
      await adapter.initialize(adapterConfig);
      this.eventBus.emit('adapter:initialized', { name });
    }

    // Register workers with eligible adapters
    for (const metadata of this.registry.all()) {
      const eligibleStrategies = getEligibleStrategies(metadata.config);

      for (const strategy of eligibleStrategies) {
        const adapter = this.adapters.get(strategy);
        if (adapter) {
          await adapter.register(metadata);
          this.logger.debug(
            { worker: metadata.name, adapter: strategy },
            'Worker registered with adapter'
          );
        }
      }

      this.eventBus.emit('worker:registered', {
        name: metadata.name,
        strategies: eligibleStrategies,
      });
    }

    this._initialized = true;
    this._accepting = true;

    this.logger.info(
      {
        adapters: this.getAdapters(),
        workers: this.registry.names(),
      },
      'JobRunner initialized'
    );
  }

  // ============================================================================
  // Execution
  // ============================================================================

  /**
   * Resolve the execution strategy for a job.
   *
   * Priority:
   * 1. Explicit strategy in options
   * 2. Runner default strategy
   * 3. First eligible strategy from worker config
   */
  private resolveStrategy(
    workerConfig: WorkerMetadata['config'],
    options?: ExecutionOptions
  ): ExecutionStrategy {
    // Priority 1: Explicit strategy in options
    if (options?.strategy) {
      return options.strategy;
    }

    // Priority 2: Runner default strategy
    if (this.config.defaultStrategy) {
      return this.config.defaultStrategy;
    }

    // Priority 3: First eligible strategy from worker config
    const eligibleStrategies = getEligibleStrategies(workerConfig);
    if (eligibleStrategies.length > 0) {
      return eligibleStrategies[0]!;
    }

    throw new ConfigurationError(
      `No eligible strategy found for worker "${workerConfig.name}"`,
      { workerName: workerConfig.name }
    );
  }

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
  async execute<TData = unknown, TResult = unknown>(
    workerName: string,
    data: TData,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    if (!this._initialized) {
      throw new ConfigurationError(
        'JobRunner not initialized. Call initialize() before execute().'
      );
    }

    if (!this._accepting) {
      throw new ConfigurationError(
        'JobRunner is not accepting new jobs (shutting down).'
      );
    }

    // Get worker metadata
    const metadata = this.registry.get(workerName);
    if (!metadata) {
      throw new WorkerNotFoundError(workerName);
    }

    // Resolve strategy
    const strategy = this.resolveStrategy(metadata.config, options);

    // Get adapter for strategy
    const adapter = this.adapters.get(strategy);
    if (!adapter) {
      throw new AdapterNotFoundError(strategy);
    }

    // Check if worker is eligible for this strategy
    if (!isEligible(metadata.config, strategy)) {
      throw new ConfigurationError(
        `Worker "${workerName}" is not eligible for strategy "${strategy}"`,
        { workerName, strategy }
      );
    }

    return this.executeWithAdapter<TData, TResult>(
      adapter,
      metadata,
      data,
      options
    );
  }

  /**
   * Execute a job with a specific adapter.
   *
   * @param adapterName - Name of the adapter to use
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options
   * @returns Execution result
   */
  async executeWith<TData = unknown, TResult = unknown>(
    adapterName: string,
    workerName: string,
    data: TData,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    if (!this._initialized) {
      throw new ConfigurationError(
        'JobRunner not initialized. Call initialize() before executeWith().'
      );
    }

    if (!this._accepting) {
      throw new ConfigurationError(
        'JobRunner is not accepting new jobs (shutting down).'
      );
    }

    // Get adapter
    const adapter = this.adapters.get(adapterName);
    if (!adapter) {
      throw new AdapterNotFoundError(adapterName);
    }

    // Get worker metadata
    const metadata = this.registry.get(workerName);
    if (!metadata) {
      throw new WorkerNotFoundError(workerName);
    }

    return this.executeWithAdapter<TData, TResult>(
      adapter,
      metadata,
      data,
      options
    );
  }

  /**
   * Internal method to execute a job with a specific adapter.
   */
  private async executeWithAdapter<TData, TResult>(
    adapter: ExecutionAdapter,
    metadata: WorkerMetadata,
    data: TData,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    const strategy = adapter.name as ExecutionStrategy;
    const trace = options?.trace ?? generateTraceContext();
    const startTime = Date.now();

    // Create execution context
    const context = createExecutionContext({
      workerName: metadata.name,
      strategy,
      logger: this.config.createChildLogger
        ? this.config.createChildLogger({
            executionId: '',
            workerName: metadata.name,
            attemptNumber: 1,
            timestamp: new Date(),
            strategy,
            log: this.logger,
            trace,
            metadata: {},
          })
        : this.logger,
      trace,
      metadata: {},
    });

    // Emit job:started event
    this.eventBus.emit('job:started', {
      executionId: context.executionId,
      workerName: metadata.name,
      strategy,
      timestamp: context.timestamp,
      trace,
    });

    // Resolve worker instance
    const worker = this.registry.resolve<TData, TResult>(metadata.name);

    // Initialize worker if needed
    if (this.factory instanceof DefaultWorkerFactory) {
      await this.factory.initialize(metadata, worker);
    }

    // Create middleware context
    const middlewareContext = createMiddlewareContext({
      context,
      data,
      worker,
      adapter,
    });

    // Create the execution function that the adapter will call
    const executeWithMiddleware = async (): Promise<ExecutionResult<TResult>> => {
      return this.middleware.execute(middlewareContext, async () => {
        // This is the final handler - the execution middleware handles the actual worker execution
        // The execution middleware is part of the default middleware stack
        return { status: 'completed' as const };
      }) as Promise<ExecutionResult<TResult>>;
    };

    try {
      // Dispatch to adapter
      const result = await adapter.dispatch<TResult>(
        metadata.name,
        data,
        executeWithMiddleware,
        options
      );

      // Emit job:completed event
      const duration = Date.now() - startTime;
      this.eventBus.emit('job:completed', {
        executionId: context.executionId,
        workerName: metadata.name,
        strategy,
        timestamp: context.timestamp,
        trace,
        duration,
        result: result.result,
      });

      return result;
    } catch (error) {
      // Emit job:failed event
      const duration = Date.now() - startTime;
      this.eventBus.emit('job:failed', {
        executionId: context.executionId,
        workerName: metadata.name,
        strategy,
        timestamp: context.timestamp,
        trace,
        duration,
        error: error as Error,
        attemptNumber: context.attemptNumber,
        willRetry: false, // Adapter determines this
      });

      throw error;
    }
  }


  // ============================================================================
  // Graceful Shutdown
  // ============================================================================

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
  async shutdown(options: ShutdownOptions = {}): Promise<ShutdownResult> {
    const timeout = options.timeout ?? 30000;
    const drainTimeout = options.drainTimeout ?? timeout;
    const force = options.force ?? false;

    this.logger.info({ timeout, drainTimeout, force }, 'Starting JobRunner shutdown');

    // Emit shutdown:started event
    this.eventBus.emit('shutdown:started', { timeout });

    // Phase 1: Stop accepting new jobs
    this._accepting = false;
    for (const adapter of this.adapters.values()) {
      if (adapter.stopAccepting) {
        adapter.stopAccepting();
      }
    }

    // Phase 2: Wait for in-flight jobs (unless force)
    if (!force) {
      const drainPromises: Promise<void>[] = [];

      for (const adapter of this.adapters.values()) {
        if (adapter.whenIdle) {
          drainPromises.push(adapter.whenIdle());
        }
      }

      if (drainPromises.length > 0) {
        await Promise.race([
          Promise.all(drainPromises),
          this.sleep(drainTimeout),
        ]);
      }
    }

    // Phase 3: Shutdown adapters (with timeout)
    const shutdownPromises = Array.from(this.adapters.values()).map(
      async (adapter) => {
        try {
          await Promise.race([
            adapter.shutdown(),
            this.sleep(timeout).then(() => {
              throw new Error(`Adapter "${adapter.name}" shutdown timed out`);
            }),
          ]);
          return { adapter: adapter.name, success: true };
        } catch (error) {
          this.logger.error(
            { adapter: adapter.name, error },
            'Adapter shutdown failed'
          );
          return {
            adapter: adapter.name,
            success: false,
            error: error as Error,
          };
        }
      }
    );

    const adapterResults = await Promise.allSettled(shutdownPromises);

    // Mark as not initialized
    this._initialized = false;

    // Get remaining active jobs
    const activeJobsRemaining = this.getActiveExecutionCount();

    const result: ShutdownResult = {
      success: adapterResults.every(
        (r) => r.status === 'fulfilled' && r.value.success
      ),
      activeJobsRemaining,
      adapterResults,
    };

    // Emit shutdown:completed event
    this.eventBus.emit('shutdown:completed', result);

    this.logger.info(
      { success: result.success, activeJobsRemaining },
      'JobRunner shutdown complete'
    );

    return result;
  }

  /**
   * Sleep helper for timeouts.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a new JobRunner instance.
 *
 * @param config - JobRunner configuration
 * @returns New JobRunner instance
 */
export function createJobRunner(config?: JobRunnerConfig): JobRunner {
  return new JobRunner(config);
}

