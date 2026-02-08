import { TraceContext, ExecutionResult, ExecutionOptions, WorkerFactory, JobMiddleware, Logger, WorkerMetadata, JobRunner, MemoryAdapter, ExecutionContext } from '@apollo-deploy/job-runner';
export { BaseWorker, ExecutionContext, ExecutionOptions, ExecutionResult, Logger, TraceContext, ValidationIssue, ValidationResult, WorkerConfig, WorkerMetadata } from '@apollo-deploy/job-runner';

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

/**
 * Configuration for TestRunner.
 */
interface TestRunnerConfig {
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
interface TestExecutionOptions extends ExecutionOptions {
    /** Override ExecutionContext fields for testing */
    contextOverrides?: Partial<ExecutionContextOverrides>;
}
/**
 * Fields that can be overridden in ExecutionContext for testing.
 */
interface ExecutionContextOverrides {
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
interface ExecutionHistoryEntry {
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
declare class TestRunner {
    /** Internal JobRunner instance */
    private readonly runner;
    /** MemoryAdapter instance */
    private readonly adapter;
    /** Execution history */
    private readonly history;
    /** Logger instance */
    private readonly logger;
    /** Configuration */
    private readonly config;
    /**
     * Create a new TestRunner.
     *
     * @param config - TestRunner configuration
     */
    constructor(config?: TestRunnerConfig);
    /**
     * Initialize the TestRunner.
     * Must be called before executing jobs.
     */
    initialize(): Promise<void>;
    /**
     * Shutdown the TestRunner.
     * Should be called after tests complete.
     */
    shutdown(): Promise<void>;
    /**
     * Check if the TestRunner is initialized.
     */
    isInitialized(): boolean;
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
    execute<TData = unknown, TResult = unknown>(workerName: string, data: TData, options?: TestExecutionOptions): Promise<ExecutionResult<TResult>>;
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
    executeAndWait<TData = unknown, TResult = unknown>(workerName: string, data: TData, options?: TestExecutionOptions): Promise<ExecutionResult<TResult>>;
    /**
     * Get the execution history.
     *
     * @returns Array of execution history entries
     */
    getExecutionHistory(): ExecutionHistoryEntry[];
    /**
     * Get execution history for a specific worker.
     *
     * @param workerName - Worker name to filter by
     * @returns Filtered execution history
     */
    getExecutionHistoryFor(workerName: string): ExecutionHistoryEntry[];
    /**
     * Get the last execution history entry.
     *
     * @returns Last execution entry or undefined
     */
    getLastExecution(): ExecutionHistoryEntry | undefined;
    /**
     * Clear the execution history.
     */
    clearExecutionHistory(): void;
    /**
     * Get all registered workers.
     *
     * @returns Array of worker metadata
     */
    getWorkers(): WorkerMetadata[];
    /**
     * Get the underlying JobRunner instance.
     * Use with caution - primarily for advanced testing scenarios.
     *
     * @returns JobRunner instance
     */
    getJobRunner(): JobRunner;
    /**
     * Get the MemoryAdapter instance.
     * Use with caution - primarily for advanced testing scenarios.
     *
     * @returns MemoryAdapter instance
     */
    getAdapter(): MemoryAdapter;
    /**
     * Create a mock ExecutionContext for testing.
     *
     * @param overrides - Fields to override
     * @returns Mock ExecutionContext
     */
    createMockContext(overrides?: Partial<ExecutionContextOverrides>): ExecutionContext;
}
/**
 * Create a new TestRunner instance.
 *
 * @param config - TestRunner configuration
 * @returns New TestRunner instance
 */
declare function createTestRunner(config?: TestRunnerConfig): TestRunner;

export { type ExecutionContextOverrides, type ExecutionHistoryEntry, type TestExecutionOptions, TestRunner, type TestRunnerConfig, createTestRunner };
