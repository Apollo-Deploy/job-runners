/**
 * CronAdapter - Scheduled execution adapter
 *
 * Implements the ExecutionAdapter interface for cron-based job execution.
 * Uses node-cron for reliable cron scheduling.
 *
 * Features:
 * - Automatic scheduling based on cron expressions
 * - Timezone support
 * - Overlap prevention (skip if previous execution is running)
 * - Manual execution rejection (cron workers run on schedule only)
 *
 * @packageDocumentation
 */

import type { ScheduledTask } from 'node-cron';
import type {
  ExecutionAdapter,
  AdapterConfig,
  AdapterFeature,
  WorkerMetadata,
  ExecutionOptions,
  ExecutionResult,
  Logger,
  TraceContext,
  WorkerFactory,
  MiddlewarePipelineType,
} from '@apollo-deploy/job-runner';
import {
  ConfigurationError,
  generateTraceContext,
  executePipeline,
} from '@apollo-deploy/job-runner';

/**
 * Configuration options for CronAdapter.
 */
export interface CronAdapterConfig {
  /** Default timezone for cron schedules (default: 'UTC') */
  defaultTimezone?: string;
  /** Default overlap prevention setting (default: true) */
  defaultPreventOverlap?: boolean;
}

/**
 * Internal state for a scheduled worker.
 */
interface ScheduledWorker {
  /** Worker metadata */
  metadata: WorkerMetadata;
  /** node-cron scheduled task */
  task: ScheduledTask;
  /** Whether an execution is currently running */
  isRunning: boolean;
  /** Count of skipped executions due to overlap */
  skippedCount: number;
}

/**
 * CronAdapter - Scheduled job execution.
 *
 * @example
 * ```typescript
 * import { CronAdapter } from '@apollo-deploy/job-runner-cron';
 *
 * const adapter = new CronAdapter({
 *   defaultTimezone: 'America/New_York',
 * });
 *
 * await adapter.initialize(config);
 *
 * // Workers are scheduled automatically during registration
 * // Manual execution throws ConfigurationError
 * ```
 */
export class CronAdapter implements ExecutionAdapter {
  /** Adapter name (must equal ExecutionStrategy) */
  readonly name = 'cron' as const;

  /** Adapter configuration */
  private config: Required<CronAdapterConfig>;

  /** Adapter dependencies from JobRunner */
  private _adapterConfig?: AdapterConfig;

  /** Logger instance */
  private logger?: Logger;

  /** Scheduled workers by name */
  private readonly scheduledWorkers = new Map<string, ScheduledWorker>();

  /** Whether the adapter is accepting new registrations */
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

  /** node-cron module (dynamically imported) */
  private cron?: typeof import('node-cron');

  /**
   * Create a new CronAdapter.
   *
   * @param config - Adapter configuration
   */
  constructor(config: CronAdapterConfig = {}) {
    this.config = {
      defaultTimezone: config.defaultTimezone ?? 'UTC',
      defaultPreventOverlap: config.defaultPreventOverlap ?? true,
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
    this.factory = config.factory;
    this.middlewarePipeline = config.middleware as MiddlewarePipelineType;

    // Dynamically import node-cron to avoid hard dependency
    this.cron = await import('node-cron');

    this.initialized = true;
    this.accepting = true;

    this.logger?.debug({ adapter: this.name }, 'CronAdapter initialized');
  }

  /**
   * Graceful shutdown.
   * Stops all scheduled tasks and waits for active executions.
   */
  async shutdown(): Promise<void> {
    this.accepting = false;

    // Stop all scheduled tasks
    for (const [workerName, scheduled] of this.scheduledWorkers) {
      this.logger?.debug(
        { adapter: this.name, worker: workerName },
        'Stopping scheduled task'
      );
      scheduled.task.stop();
    }

    // Wait for active executions to complete
    if (this.activeExecutions > 0) {
      this.logger?.debug(
        { activeExecutions: this.activeExecutions },
        'Waiting for active executions to complete'
      );
      await this.whenIdle();
    }

    // Clear state
    this.scheduledWorkers.clear();
    this.initialized = false;

    this.logger?.debug({ adapter: this.name }, 'CronAdapter shutdown complete');
  }

  /**
   * Stop accepting new registrations.
   */
  stopAccepting(): void {
    this.accepting = false;

    // Also stop all scheduled tasks from triggering new executions
    for (const scheduled of this.scheduledWorkers.values()) {
      scheduled.task.stop();
    }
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
   * Parses the cron schedule and sets up the scheduled task.
   *
   * @param metadata - Worker metadata
   */
  async register(metadata: WorkerMetadata): Promise<void> {
    if (!this.cron) {
      throw new ConfigurationError('CronAdapter not initialized');
    }

    const cronConfig = metadata.config.cron;
    if (!cronConfig?.schedule) {
      throw new ConfigurationError(
        `Worker "${metadata.name}" is missing required cron.schedule configuration`,
        { workerName: metadata.name }
      );
    }

    // Validate cron expression
    if (!this.cron.validate(cronConfig.schedule)) {
      throw new ConfigurationError(
        `Invalid cron expression for worker "${metadata.name}": ${cronConfig.schedule}`,
        { workerName: metadata.name, schedule: cronConfig.schedule }
      );
    }

    const timezone = cronConfig.timezone ?? this.config.defaultTimezone;
    const preventOverlap = cronConfig.preventOverlap ?? this.config.defaultPreventOverlap;

    // Create the scheduled task
    const task = this.cron.schedule(
      cronConfig.schedule,
      () => this.onScheduledTick(metadata.name),
      {
        scheduled: true,
        timezone,
      }
    );

    // Store the scheduled worker
    this.scheduledWorkers.set(metadata.name, {
      metadata,
      task,
      isRunning: false,
      skippedCount: 0,
    });

    this.logger?.debug(
      {
        adapter: this.name,
        worker: metadata.name,
        schedule: cronConfig.schedule,
        timezone,
        preventOverlap,
      },
      'Worker registered with CronAdapter'
    );
  }

  /**
   * Dispatch a job for execution.
   *
   * IMPORTANT: Manual execution is NOT allowed for cron workers.
   * This method always throws a ConfigurationError.
   *
   * @param workerName - Name of the worker to execute
   * @throws ConfigurationError - Always throws, manual execution not allowed
   */
  async dispatch<TResult>(
    workerName: string,
    _data: unknown,
    _execute: () => Promise<ExecutionResult<TResult>>,
    _options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>> {
    throw new ConfigurationError(
      `Manual execution is not allowed for cron-scheduled worker "${workerName}". ` +
        'Cron workers run automatically on their configured schedule.',
      { workerName, adapter: this.name }
    );
  }

  /**
   * Check if adapter supports a feature.
   *
   * @param feature - Feature to check
   * @returns True if supported
   */
  supports(feature: AdapterFeature): boolean {
    switch (feature) {
      case 'scheduling':
        return true;
      case 'retry':
        return false; // Cron jobs don't retry on failure
      case 'idempotency':
        return false; // Each scheduled run is unique
      case 'progress':
        return false; // No progress tracking
      case 'delay':
        return false; // Scheduling is via cron expression
      case 'priority':
        return false; // No priority
      case 'events':
        return false; // Use EventAdapter for events
      default:
        return false;
    }
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  /**
   * Handle a scheduled tick (cron trigger).
   * This is called by node-cron when the schedule fires.
   */
  private async onScheduledTick(workerName: string): Promise<void> {
    const scheduled = this.scheduledWorkers.get(workerName);
    if (!scheduled) {
      this.logger?.warn(
        { adapter: this.name, worker: workerName },
        'Scheduled tick for unknown worker'
      );
      return;
    }

    // Check overlap prevention
    const preventOverlap =
      scheduled.metadata.config.cron?.preventOverlap ??
      this.config.defaultPreventOverlap;

    if (preventOverlap && scheduled.isRunning) {
      scheduled.skippedCount++;
      this.logger?.debug(
        {
          adapter: this.name,
          worker: workerName,
          skippedCount: scheduled.skippedCount,
        },
        'Skipping scheduled execution (previous still running)'
      );
      return;
    }

    // Execute the worker
    await this.executeScheduledWorker(scheduled);
  }

  /**
   * Execute a scheduled worker.
   */
  private async executeScheduledWorker(scheduled: ScheduledWorker): Promise<void> {
    const { metadata } = scheduled;

    scheduled.isRunning = true;
    this.activeExecutions++;

    try {
      // Generate trace context (cron jobs have no parent trace)
      const trace: TraceContext = generateTraceContext();

      this.logger?.info(
        {
          adapter: this.name,
          worker: metadata.name,
          traceId: trace.traceId,
        },
        'Starting scheduled execution'
      );

      // Ensure we have the required dependencies
      if (!this.factory || !this.middlewarePipeline) {
        throw new ConfigurationError('CronAdapter not properly initialized');
      }

      // Execute through the unified pipeline
      const result = await executePipeline({
        metadata,
        data: undefined, // Cron jobs have no input data
        strategy: 'cron',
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
        'Scheduled execution completed'
      );
    } catch (error) {
      this.logger?.error(
        {
          adapter: this.name,
          worker: metadata.name,
          error: error instanceof Error ? error.message : String(error),
        },
        'Scheduled execution failed'
      );
      // Cron jobs don't retry on failure - error is logged and execution ends
    } finally {
      scheduled.isRunning = false;
      this.activeExecutions--;
      this.checkIdle();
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

  // ============================================================================
  // Getters for testing
  // ============================================================================

  /**
   * Get the current configuration.
   */
  getConfig(): CronAdapterConfig {
    return { ...this.config };
  }

  /**
   * Check if adapter is initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Check if adapter is accepting new registrations.
   */
  isAccepting(): boolean {
    return this.accepting;
  }

  /**
   * Get the number of scheduled workers.
   */
  getScheduledWorkerCount(): number {
    return this.scheduledWorkers.size;
  }

  /**
   * Get scheduled worker info by name.
   */
  getScheduledWorker(name: string): {
    isRunning: boolean;
    skippedCount: number;
  } | undefined {
    const scheduled = this.scheduledWorkers.get(name);
    if (!scheduled) return undefined;
    return {
      isRunning: scheduled.isRunning,
      skippedCount: scheduled.skippedCount,
    };
  }

  /**
   * Get the adapter configuration from JobRunner.
   */
  getAdapterConfig(): AdapterConfig | undefined {
    return this._adapterConfig;
  }

  /**
   * Manually trigger a scheduled worker (for testing only).
   * This bypasses the cron schedule and executes immediately.
   *
   * @internal
   */
  async _triggerForTesting(workerName: string): Promise<void> {
    await this.onScheduledTick(workerName);
  }
}

/**
 * Create a new CronAdapter with the given configuration.
 *
 * @param config - Adapter configuration
 * @returns New CronAdapter instance
 */
export function createCronAdapter(config?: CronAdapterConfig): CronAdapter {
  return new CronAdapter(config);
}
