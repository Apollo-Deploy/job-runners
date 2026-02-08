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

import type {
  ExecutionAdapter,
  AdapterConfig,
  AdapterFeature,
  WorkerMetadata,
  ExecutionOptions,
  ExecutionResult,
  Logger,
} from '../types.js';
import { isRetrySignal } from '../errors.js';

/**
 * Configuration options for MemoryAdapter.
 */
export interface MemoryAdapterConfig {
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
 * Cached result for idempotency.
 */
interface IdempotencyEntry<TResult = unknown> {
  /** Cached result */
  result: ExecutionResult<TResult>;
  /** Expiration timestamp */
  expiresAt: number;
}

/**
 * Pending execution for concurrency control.
 */
interface PendingExecution<TResult = unknown> {
  /** Resolve function */
  resolve: (result: ExecutionResult<TResult>) => void;
  /** Reject function */
  reject: (error: Error) => void;
  /** Execution function */
  execute: () => Promise<ExecutionResult<TResult>>;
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
export class MemoryAdapter implements ExecutionAdapter {
  /** Adapter name (must equal ExecutionStrategy) */
  readonly name = 'memory' as const;

  /** Adapter configuration */
  private config: MemoryAdapterConfig;

  /** Adapter dependencies from JobRunner */
  private _adapterConfig?: AdapterConfig;

  /** Logger instance */
  private logger?: Logger;

  /** Registered workers */
  private readonly workers = new Map<string, WorkerMetadata>();

  /** Idempotency cache */
  private readonly idempotencyCache = new Map<string, IdempotencyEntry>();

  /** Current number of active executions */
  private activeExecutions = 0;

  /** Queue of pending executions (for concurrency limiting) */
  private readonly pendingQueue: PendingExecution[] = [];

  /** Whether the adapter is accepting new jobs */
  private accepting = true;

  /** Whether the adapter has been initialized */
  private initialized = false;

  /** Promise that resolves when adapter becomes idle */
  private idlePromise?: Promise<void>;
  private idleResolve?: () => void;

  /**
   * Create a new MemoryAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config: MemoryAdapterConfig = {}) {
    this.config = {
      concurrency: config.concurrency ?? Infinity,
      defaultAttempts: config.defaultAttempts ?? 3,
      defaultRetryDelay: config.defaultRetryDelay ?? 1000,
      idempotencyTTL: config.idempotencyTTL ?? 3600000, // 1 hour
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
    this.initialized = true;
    this.accepting = true;

    this.logger?.debug({ adapter: this.name }, 'MemoryAdapter initialized');
  }

  /**
   * Graceful shutdown.
   * Waits for active executions to complete.
   */
  async shutdown(): Promise<void> {
    this.accepting = false;

    // Wait for active executions to complete
    if (this.activeExecutions > 0) {
      await this.whenIdle();
    }

    // Clear caches
    this.idempotencyCache.clear();
    this.workers.clear();
    this.initialized = false;

    this.logger?.debug({ adapter: this.name }, 'MemoryAdapter shutdown complete');
  }

  /**
   * Stop accepting new jobs.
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
   *
   * @param metadata - Worker metadata
   */
  async register(metadata: WorkerMetadata): Promise<void> {
    this.workers.set(metadata.name, metadata);
    this.logger?.debug(
      { adapter: this.name, worker: metadata.name },
      'Worker registered with MemoryAdapter'
    );
  }

  /**
   * Dispatch a job for execution.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param execute - Middleware-wrapped execution function
   * @param options - Execution options
   * @returns Execution result
   */
  async dispatch<TResult>(
    _workerName: string,
    _data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    // Check if accepting new jobs
    if (!this.accepting) {
      throw new Error('MemoryAdapter is not accepting new jobs (shutting down)');
    }

    // Check idempotency
    if (options?.idempotencyKey) {
      const cached = this.checkIdempotency<TResult>(options.idempotencyKey);
      if (cached) {
        this.logger?.debug(
          { idempotencyKey: options.idempotencyKey },
          'Returning cached result (idempotency)'
        );
        return cached;
      }
    }

    // Execute with concurrency control
    const result = await this.executeWithConcurrency<TResult>(execute, options);

    // Cache result for idempotency
    if (options?.idempotencyKey) {
      this.cacheResult(options.idempotencyKey, result);
    }

    return result;
  }

  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature: AdapterFeature): boolean {
    switch (feature) {
      case 'retry':
        return true;
      case 'idempotency':
        return true;
      case 'progress':
        return false; // No progress tracking in memory
      case 'delay':
        return true; // Supports delay via setTimeout
      case 'priority':
        return false; // No priority queue
      case 'scheduling':
        return false; // No scheduling
      case 'events':
        return false; // No event subscription
      default:
        return false;
    }
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  /**
   * Execute with concurrency control.
   * Uses a semaphore pattern to limit concurrent executions.
   */
  private async executeWithConcurrency<TResult>(
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    const concurrency = this.config.concurrency ?? Infinity;

    // If under concurrency limit, execute immediately
    if (this.activeExecutions < concurrency) {
      return this.executeWithRetry(execute, options);
    }

    // Otherwise, queue the execution
    return new Promise<ExecutionResult<TResult>>((resolve, reject) => {
      this.pendingQueue.push({
        resolve: resolve as (result: ExecutionResult) => void,
        reject,
        execute: execute as () => Promise<ExecutionResult>,
      });
    });
  }

  /**
   * Execute with retry handling.
   * Handles RetrySignal by delaying and retrying.
   */
  private async executeWithRetry<TResult>(
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    this.activeExecutions++;

    try {
      const maxAttempts = options?.attempts ?? this.config.defaultAttempts ?? 3;
      let lastError: Error | undefined;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          // Handle delay option
          if (options?.delay && attempt === 1) {
            await this.sleep(options.delay);
          }

          const result = await execute();
          return result;
        } catch (error) {
          // Handle RetrySignal
          if (isRetrySignal(error)) {
            const delay = error.delay ?? this.config.defaultRetryDelay ?? 1000;
            this.logger?.debug(
              { attempt, maxAttempts, delay, reason: error.reason },
              'RetrySignal received, retrying after delay'
            );

            if (attempt < maxAttempts) {
              await this.sleep(delay);
              continue;
            }
          }

          lastError = error as Error;

          // If not a RetrySignal or last attempt, throw
          if (!isRetrySignal(error) || attempt >= maxAttempts) {
            throw error;
          }
        }
      }

      // Should not reach here, but throw last error if we do
      throw lastError ?? new Error('Execution failed after all retry attempts');
    } finally {
      this.activeExecutions--;
      this.processQueue();
      this.checkIdle();
    }
  }

  /**
   * Process the pending queue.
   * Called after an execution completes to start the next queued job.
   */
  private processQueue(): void {
    const concurrency = this.config.concurrency ?? Infinity;

    while (
      this.pendingQueue.length > 0 &&
      this.activeExecutions < concurrency
    ) {
      const pending = this.pendingQueue.shift();
      if (pending) {
        // Execute the pending job
        this.executeWithRetry(pending.execute)
          .then(pending.resolve)
          .catch(pending.reject);
      }
    }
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

  /**
   * Check idempotency cache for a cached result.
   */
  private checkIdempotency<TResult>(key: string): ExecutionResult<TResult> | null {
    const entry = this.idempotencyCache.get(key);

    if (!entry) {
      return null;
    }

    // Check if expired
    if (Date.now() > entry.expiresAt) {
      this.idempotencyCache.delete(key);
      return null;
    }

    // Return cached result with deduplicated status
    return {
      ...entry.result,
      status: 'deduplicated',
    } as ExecutionResult<TResult>;
  }

  /**
   * Cache a result for idempotency.
   */
  private cacheResult<TResult>(key: string, result: ExecutionResult<TResult>): void {
    const ttl = this.config.idempotencyTTL ?? 3600000;
    this.idempotencyCache.set(key, {
      result: result as ExecutionResult,
      expiresAt: Date.now() + ttl,
    });

    // Schedule cleanup
    setTimeout(() => {
      this.idempotencyCache.delete(key);
    }, ttl);
  }

  /**
   * Sleep for a specified duration.
   * Zero-dependency implementation using Promise + setTimeout.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ============================================================================
  // Getters for testing
  // ============================================================================

  /**
   * Get the current configuration.
   */
  getConfig(): MemoryAdapterConfig {
    return { ...this.config };
  }

  /**
   * Check if adapter is initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Check if adapter is accepting new jobs.
   */
  isAccepting(): boolean {
    return this.accepting;
  }

  /**
   * Get the number of pending executions in the queue.
   */
  getPendingCount(): number {
    return this.pendingQueue.length;
  }

  /**
   * Get the idempotency cache size.
   */
  getIdempotencyCacheSize(): number {
    return this.idempotencyCache.size;
  }

  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig(): AdapterConfig | undefined {
    return this._adapterConfig;
  }
}

/**
 * Create a new MemoryAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New MemoryAdapter instance
 */
export function createMemoryAdapter(config?: MemoryAdapterConfig): MemoryAdapter {
  return new MemoryAdapter(config);
}
