/**
 * TestRunner - Testing utility for job-runner workers
 *
 * Provides a simplified interface for testing workers with:
 * - Implicit MemoryAdapter (no external dependencies)
 * - ExecutionContext mocking
 * - Execution history tracking
 * - Synchronous execution via executeAndWait()
 *
 * @packageDocumentation
 */

import {
  JobRunner,
  MemoryAdapter,
  createExecutionContext,
  generateTraceContext,
  type ExecutionContext,
  type ExecutionOptions,
  type ExecutionResult,
  type JobMiddleware,
  type Logger,
  type TraceContext,
  type WorkerFactory,
  type WorkerMetadata,
} from '@apollo-deploy/job-runner';

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for TestRunner.
 */
export interface TestRunnerConfig {
  /** Explicit worker registration */
  workers?: (new (...args: unknown[]) => unknown)[];
  /** Worker factory for DI */
  factory?: WorkerFactory;
  /** Custom middleware */
  middleware?: JobMiddleware[];
  /** Logger instance */
  logger?: Logger;
}

/**
 * Options for test execution.
 */
export interface TestExecutionOptions extends ExecutionOptions {
  /** Override ExecutionContext fields for testing */
  contextOverrides?: Partial<ExecutionContextOverrides>;
}

/**
 * Fields that can be overridden in ExecutionContext for testing.
 */
export interface ExecutionContextOverrides {
  /** Override execution ID */
  executionId?: string;
  /** Override attempt number */
  attemptNumber?: number;
  /** Override timestamp */
  timestamp?: Date;
  /** Override trace context */
  trace?: TraceContext;
  /** Override metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Entry in the execution history.
 */
export interface ExecutionHistoryEntry {
  /** Worker name */
  workerName: string;
  /** Input data */
  data: unknown;
  /** Execution result (if successful) */
  result?: ExecutionResult;
  /** Error (if failed) */
  error?: Error;
  /** Execution status */
  status: 'completed' | 'failed';
  /** Execution context snapshot */
  context: {
    executionId: string;
    workerName: string;
    attemptNumber: number;
    timestamp: Date;
    strategy: string;
    trace: TraceContext;
    metadata: Record<string, unknown>;
  };
  /** Execution start time */
  startedAt: Date;
  /** Execution end time */
  endedAt: Date;
  /** Execution duration in ms */
  duration: number;
}

// ============================================================================
// No-op Logger
// ============================================================================

const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// ============================================================================
// TestRunner Class
// ============================================================================

/**
 * TestRunner - Testing utility for job-runner workers.
 *
 * Implicitly uses MemoryAdapter for fast, isolated testing.
 * Provides execution history tracking and context mocking.
 *
 * @example
 * ```typescript
 * const runner = new TestRunner({
 *   workers: [EmailWorker, NotificationWorker],
 * });
 *
 * await runner.initialize();
 *
 * const result = await runner.executeAndWait('email-send', {
 *   to: 'user@example.com',
 * });
 *
 * expect(result.status).toBe('completed');
 *
 * const history = runner.getExecutionHistory();
 * expect(history).toHaveLength(1);
 *
 * await runner.shutdown();
 * ```
 */
export class TestRunner {
  /** Internal JobRunner instance */
  private readonly runner: JobRunner;

  /** MemoryAdapter instance */
  private readonly adapter: MemoryAdapter;

  /** Execution history */
  private readonly history: ExecutionHistoryEntry[] = [];

  /** Logger instance */
  private readonly logger: Logger;

  /** Configuration */
  private readonly config: TestRunnerConfig;

  /**
   * Create a new TestRunner.
   *
   * @param config - TestRunner configuration
   */
  constructor(config: TestRunnerConfig = {}) {
    this.config = config;
    this.logger = this.config.logger ?? noopLogger;

    // Create MemoryAdapter with default config
    this.adapter = new MemoryAdapter({
      concurrency: Infinity, // No concurrency limits in tests
      defaultAttempts: 1, // Single attempt by default in tests
      defaultRetryDelay: 0, // No delay in tests
      idempotencyTTL: 60000, // 1 minute TTL for tests
    });

    // Create JobRunner with MemoryAdapter
    this.runner = new JobRunner({
      workers: config.workers,
      factory: config.factory,
      middleware: config.middleware ?? [],
      logger: this.logger,
      defaultStrategy: 'memory', // Force memory strategy
    });

    // Add MemoryAdapter
    this.runner.use(this.adapter);
  }

  // ============================================================================
  // Lifecycle
  // ============================================================================

  /**
   * Initialize the TestRunner.
   * Must be called before executing jobs.
   */
  async initialize(): Promise<void> {
    await this.runner.initialize();
    this.logger.debug('TestRunner initialized');
  }

  /**
   * Shutdown the TestRunner.
   * Should be called after tests complete.
   */
  async shutdown(): Promise<void> {
    await this.runner.shutdown({ timeout: 5000 });
    this.logger.debug('TestRunner shutdown complete');
  }

  /**
   * Check if the TestRunner is initialized.
   */
  isInitialized(): boolean {
    return this.runner.isInitialized();
  }

  // ============================================================================
  // Execution
  // ============================================================================

  /**
   * Execute a job.
   *
   * This method returns immediately after dispatching the job.
   * For MemoryAdapter, this is effectively synchronous.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options with optional context overrides
   * @returns Execution result
   */
  async execute<TData = unknown, TResult = unknown>(
    workerName: string,
    data: TData,
    options?: TestExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    const startedAt = new Date();
    const startTime = Date.now();

    // Build execution options
    const execOptions: ExecutionOptions = {
      ...options,
      strategy: 'memory', // Force memory strategy
    };

    // Apply context overrides via trace if provided
    if (options?.contextOverrides?.trace) {
      execOptions.trace = options.contextOverrides.trace;
    }

    // Create a context snapshot for history
    const trace = execOptions.trace ?? generateTraceContext();
    const contextSnapshot = {
      executionId: options?.contextOverrides?.executionId ?? 'pending',
      workerName,
      attemptNumber: options?.contextOverrides?.attemptNumber ?? 1,
      timestamp: options?.contextOverrides?.timestamp ?? startedAt,
      strategy: 'memory',
      trace,
      metadata: options?.contextOverrides?.metadata ?? {},
    };

    try {
      // Execute via JobRunner (always uses MemoryAdapter)
      const result = await this.runner.execute<TData, TResult>(workerName, data, execOptions);

      const endedAt = new Date();
      const duration = Date.now() - startTime;

      // Record successful execution
      this.history.push({
        workerName,
        data,
        result,
        status: 'completed',
        context: contextSnapshot,
        startedAt,
        endedAt,
        duration,
      });

      return result;
    } catch (error) {
      const endedAt = new Date();
      const duration = Date.now() - startTime;

      // Record failed execution
      this.history.push({
        workerName,
        data,
        error: error as Error,
        status: 'failed',
        context: contextSnapshot,
        startedAt,
        endedAt,
        duration,
      });

      throw error;
    }
  }

  /**
   * Execute a job and wait for completion.
   *
   * This is the same as execute() for MemoryAdapter since it's synchronous,
   * but provides a clearer API for tests.
   *
   * @param workerName - Name of the worker to execute
   * @param data - Job input data
   * @param options - Execution options with optional context overrides
   * @returns Execution result
   */
  async executeAndWait<TData = unknown, TResult = unknown>(
    workerName: string,
    data: TData,
    options?: TestExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    // For MemoryAdapter, execute() is already synchronous
    return this.execute<TData, TResult>(workerName, data, options);
  }

  // ============================================================================
  // History
  // ============================================================================

  /**
   * Get the execution history.
   *
   * @returns Array of execution history entries
   */
  getExecutionHistory(): ExecutionHistoryEntry[] {
    return [...this.history];
  }

  /**
   * Get execution history for a specific worker.
   *
   * @param workerName - Worker name to filter by
   * @returns Filtered execution history
   */
  getExecutionHistoryFor(workerName: string): ExecutionHistoryEntry[] {
    return this.history.filter((entry) => entry.workerName === workerName);
  }

  /**
   * Get the last execution history entry.
   *
   * @returns Last execution entry or undefined
   */
  getLastExecution(): ExecutionHistoryEntry | undefined {
    return this.history[this.history.length - 1];
  }

  /**
   * Clear the execution history.
   */
  clearExecutionHistory(): void {
    this.history.length = 0;
  }

  // ============================================================================
  // Introspection
  // ============================================================================

  /**
   * Get all registered workers.
   *
   * @returns Array of worker metadata
   */
  getWorkers(): WorkerMetadata[] {
    return this.runner.getWorkers();
  }

  /**
   * Get the underlying JobRunner instance.
   * Use with caution - primarily for advanced testing scenarios.
   *
   * @returns JobRunner instance
   */
  getJobRunner(): JobRunner {
    return this.runner;
  }

  /**
   * Get the MemoryAdapter instance.
   * Use with caution - primarily for advanced testing scenarios.
   *
   * @returns MemoryAdapter instance
   */
  getAdapter(): MemoryAdapter {
    return this.adapter;
  }

  // ============================================================================
  // Utilities
  // ============================================================================

  /**
   * Create a mock ExecutionContext for testing.
   *
   * @param overrides - Fields to override
   * @returns Mock ExecutionContext
   */
  createMockContext(overrides?: Partial<ExecutionContextOverrides>): ExecutionContext {
    const trace = overrides?.trace ?? generateTraceContext();
    return createExecutionContext({
      workerName: 'test-worker',
      strategy: 'memory',
      logger: this.logger,
      trace,
      metadata: overrides?.metadata ?? {},
      executionId: overrides?.executionId,
      attemptNumber: overrides?.attemptNumber,
      timestamp: overrides?.timestamp,
    });
  }
}

/**
 * Create a new TestRunner instance.
 *
 * @param config - TestRunner configuration
 * @returns New TestRunner instance
 */
export function createTestRunner(config?: TestRunnerConfig): TestRunner {
  return new TestRunner(config);
}
