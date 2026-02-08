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

import type {
  ExecutionAdapter,
  AdapterConfig,
  AdapterFeature,
  WorkerMetadata,
  ExecutionOptions,
  ExecutionResult,
  Logger,
  Serializer,
  WorkerFactory,
} from '../types.js';
import type { MiddlewarePipeline } from '../middleware/Pipeline.js';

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
export abstract class BaseAdapter implements ExecutionAdapter {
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
  private _initialized = false;

  /** Whether the adapter is accepting new jobs */
  private _accepting = true;

  /** Current number of active executions */
  private _activeExecutions = 0;

  /** Promise that resolves when adapter becomes idle */
  private _idlePromise?: Promise<void>;
  private _idleResolve?: () => void;

  /**
   * Initialize the adapter.
   * Stores shared dependencies and calls onInitialize for custom setup.
   *
   * @param config - Adapter configuration from JobRunner
   */
  async initialize(config: AdapterConfig): Promise<void> {
    this.adapterConfig = config;
    this.logger = config.logger;
    this.serializer = config.serializer;
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware as MiddlewarePipeline;

    await this.onInitialize();

    this._initialized = true;
    this._accepting = true;

    this.logger?.debug({ adapter: this.name }, `${this.name} initialized`);
  }

  /**
   * Graceful shutdown.
   * Waits for active executions and calls onShutdown for custom cleanup.
   */
  async shutdown(): Promise<void> {
    this._accepting = false;

    // Wait for active executions to complete
    if (this._activeExecutions > 0) {
      this.logger?.debug(
        { adapter: this.name, activeExecutions: this._activeExecutions },
        'Waiting for active executions to complete'
      );
      await this.whenIdle();
    }

    await this.onShutdown();

    this._initialized = false;

    this.logger?.debug({ adapter: this.name }, `${this.name} shutdown complete`);
  }

  /**
   * Stop accepting new jobs.
   */
  stopAccepting(): void {
    this._accepting = false;
  }

  /**
   * Get count of in-flight executions.
   */
  getActiveExecutionCount(): number {
    return this._activeExecutions;
  }

  /**
   * Returns a promise that resolves when no active executions.
   */
  whenIdle(): Promise<void> {
    if (this._activeExecutions === 0) {
      return Promise.resolve();
    }

    if (!this._idlePromise) {
      this._idlePromise = new Promise<void>((resolve) => {
        this._idleResolve = resolve;
      });
    }

    return this._idlePromise;
  }

  /**
   * Check if adapter is initialized.
   */
  isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Check if adapter is accepting new jobs.
   */
  isAccepting(): boolean {
    return this._accepting;
  }

  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig(): AdapterConfig | undefined {
    return this.adapterConfig;
  }

  // ============================================================================
  // Abstract Methods (must be implemented by subclasses)
  // ============================================================================

  /**
   * Register a worker with this adapter.
   */
  abstract register(metadata: WorkerMetadata): Promise<void>;

  /**
   * Dispatch a job for execution.
   */
  abstract dispatch<TResult>(
    workerName: string,
    data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>>;

  /**
   * Check if adapter supports a feature.
   */
  abstract supports(feature: AdapterFeature): boolean;

  // ============================================================================
  // Protected Methods (for subclass use)
  // ============================================================================

  /**
   * Custom initialization logic.
   * Override in subclasses for adapter-specific setup.
   */
  protected async onInitialize(): Promise<void> {
    // Default: no-op
  }

  /**
   * Custom shutdown logic.
   * Override in subclasses for adapter-specific cleanup.
   */
  protected async onShutdown(): Promise<void> {
    // Default: no-op
  }

  /**
   * Execute a function with active execution tracking.
   * Automatically increments/decrements the active execution count
   * and handles idle promise resolution.
   *
   * @param fn - Function to execute
   * @returns Result of the function
   */
  protected async withExecution<T>(fn: () => Promise<T>): Promise<T> {
    this._activeExecutions++;

    try {
      return await fn();
    } finally {
      this._activeExecutions--;
      this.checkIdle();
    }
  }

  /**
   * Check if adapter is idle and resolve idle promise.
   */
  protected checkIdle(): void {
    if (this._activeExecutions === 0 && this._idleResolve) {
      this._idleResolve();
      this._idlePromise = undefined;
      this._idleResolve = undefined;
    }
  }

  /**
   * Assert that the adapter is initialized.
   * @throws Error if not initialized
   */
  protected assertInitialized(): void {
    if (!this._initialized) {
      throw new Error(`${this.name} not initialized`);
    }
  }

  /**
   * Assert that the adapter is accepting new jobs.
   * @throws Error if not accepting
   */
  protected assertAccepting(): void {
    if (!this._accepting) {
      throw new Error(`${this.name} is not accepting new jobs (shutting down)`);
    }
  }

  /**
   * Sleep for a specified duration.
   * Zero-dependency implementation using Promise + setTimeout.
   */
  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
