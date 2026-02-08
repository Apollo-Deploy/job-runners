/**
 * WorkerRegistry - Worker discovery and management
 *
 * The registry is responsible for:
 * - Explicit worker registration (bundler-safe)
 * - Auto-discovery via glob patterns (best-effort)
 * - Worker name validation
 * - Lazy instantiation via WorkerFactory
 *
 * @packageDocumentation
 */

import type { WorkerMetadata, DiscoveryConfig } from '../types.js';
import { ConfigurationError, WorkerNotFoundError } from '../errors.js';
import { BaseWorker, isWorkerClass, type WorkerClass } from '../base/BaseWorker.js';
import {
  DefaultWorkerFactory,
  type WorkerFactoryInterface,
} from './WorkerFactory.js';

/**
 * Worker name validation pattern.
 * - Must be kebab-case (lowercase letters, numbers, hyphens)
 * - Must start with a letter
 * - Must end with a letter or number
 * - Length: 1-64 characters
 */
const WORKER_NAME_PATTERN = /^[a-z][a-z0-9-]*[a-z0-9]$|^[a-z]$/;
const MAX_NAME_LENGTH = 64;
const MIN_NAME_LENGTH = 1;

/**
 * Validate a worker name against naming rules.
 *
 * @param name - Worker name to validate
 * @throws ConfigurationError if name is invalid
 */
export function validateWorkerName(name: string): void {
  if (!name || name.length === 0) {
    throw new ConfigurationError('Worker name cannot be empty');
  }

  if (name.length < MIN_NAME_LENGTH) {
    throw new ConfigurationError(
      `Worker name must be at least ${MIN_NAME_LENGTH} character(s)`,
      { name, minLength: MIN_NAME_LENGTH }
    );
  }

  if (name.length > MAX_NAME_LENGTH) {
    throw new ConfigurationError(
      `Worker name exceeds ${MAX_NAME_LENGTH} characters`,
      { name, length: name.length, maxLength: MAX_NAME_LENGTH }
    );
  }

  if (!WORKER_NAME_PATTERN.test(name)) {
    throw new ConfigurationError(
      'Worker name must be kebab-case: lowercase letters, numbers, and hyphens only. ' +
        'Must start with a letter and end with a letter or number.',
      { name, pattern: WORKER_NAME_PATTERN.source }
    );
  }
}

/**
 * Check if a worker name is valid without throwing.
 *
 * @param name - Worker name to check
 * @returns True if valid, false otherwise
 */
export function isValidWorkerName(name: string): boolean {
  if (!name || name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    return false;
  }
  return WORKER_NAME_PATTERN.test(name);
}

/**
 * Registry for managing worker classes and instances.
 *
 * Features:
 * - Explicit registration (bundler-safe, works everywhere)
 * - Auto-discovery via glob patterns (best-effort, may fail in bundled environments)
 * - Worker name validation (kebab-case, 1-64 chars)
 * - Lazy instantiation via WorkerFactory
 * - Deduplication (same worker registered twice is idempotent)
 *
 * @example Basic Registration
 * ```typescript
 * import { WorkerRegistry } from '@apollo-deploy/job-runner';
 *
 * const registry = new WorkerRegistry();
 *
 * // Register single worker
 * registry.register(EmailWorker);
 *
 * // Register multiple workers
 * registry.registerAll([EmailWorker, NotificationWorker, ReportWorker]);
 *
 * // Check if worker exists
 * if (registry.has('email-send')) {
 *   const metadata = registry.get('email-send');
 *   console.log(metadata?.config);
 * }
 *
 * // Resolve worker instance (lazy instantiation)
 * const worker = registry.resolve('email-send');
 * ```
 *
 * @example With Custom Factory (DI)
 * ```typescript
 * import { WorkerRegistry, DefaultWorkerFactory } from '@apollo-deploy/job-runner';
 *
 * // Factory with services injection
 * const factory = new DefaultWorkerFactory({
 *   services: {
 *     emailService: new EmailService(),
 *     logger: pino(),
 *   },
 * });
 *
 * const registry = new WorkerRegistry(factory);
 * registry.register(EmailWorker);
 *
 * // Worker will have services injected
 * const worker = registry.resolve('email-send');
 * ```
 *
 * @example Validation
 * ```typescript
 * const registry = new WorkerRegistry();
 * registry.registerAll([EmailWorker, ReportWorker]);
 *
 * // Validate all workers
 * const errors = registry.validate();
 * if (errors.length > 0) {
 *   console.error('Configuration errors:', errors);
 * }
 * ```
 */
export class WorkerRegistry {
  /** Map of worker name to metadata */
  private readonly workers = new Map<string, WorkerMetadata>();

  /** Worker factory for instantiation */
  private readonly factory: WorkerFactoryInterface;

  /** Static registry for decorator-based registration */
  private static readonly staticRegistry = new Map<string, WorkerClass>();

  /**
   * Create a new WorkerRegistry.
   *
   * @param factory - Worker factory for instantiation (default: DefaultWorkerFactory)
   */
  constructor(factory?: WorkerFactoryInterface) {
    this.factory = factory ?? new DefaultWorkerFactory();
  }

  /**
   * Register a worker class explicitly.
   * This is the bundler-safe method that works in all environments.
   *
   * @param workerClass - Worker class to register
   * @throws ConfigurationError if worker name is invalid or class is not a valid worker
   *
   * @example
   * ```typescript
   * registry.register(EmailWorker);
   * ```
   */
  register(workerClass: WorkerClass | (new (...args: unknown[]) => unknown)): void {
    if (!isWorkerClass(workerClass)) {
      throw new ConfigurationError(
        'Invalid worker class: must have a static config property with a name',
        { className: workerClass.name }
      );
    }

    const config = workerClass.config;
    const name = config.name;

    // Validate worker name
    validateWorkerName(name);

    // Check for duplicate registration
    const existing = this.workers.get(name);
    if (existing) {
      // Idempotent: same class registered twice is OK
      if (existing.workerClass === workerClass) {
        return;
      }
      // Different class with same name is an error
      throw new ConfigurationError(
        `Duplicate worker name: "${name}" is already registered`,
        { name, existingClass: existing.workerClass.name, newClass: workerClass.name }
      );
    }

    // Create metadata entry
    const metadata: WorkerMetadata = {
      name,
      config,
      workerClass,
    };

    this.workers.set(name, metadata);
  }

  /**
   * Register multiple worker classes.
   *
   * @param workers - Array of worker classes to register
   *
   * @example
   * ```typescript
   * registry.registerAll([EmailWorker, NotificationWorker, ReportWorker]);
   * ```
   */
  registerAll(workers: (WorkerClass | (new (...args: unknown[]) => unknown))[]): void {
    for (const workerClass of workers) {
      this.register(workerClass);
    }
  }

  /**
   * Auto-discover workers from file system using glob patterns.
   *
   * Note: This is best-effort and may fail in bundled environments
   * (Next.js, Vercel, Lambda) where dynamic imports don't work.
   * Use explicit registration for guaranteed compatibility.
   *
   * @param config - Discovery configuration
   * @returns Array of discovered worker metadata
   *
   * @example
   * ```typescript
   * const discovered = await registry.discover({
   *   paths: ['./workers/**\/*.ts'],
   *   pattern: '*Worker.ts',
   *   eager: true,
   * });
   * ```
   */
  async discover(config: DiscoveryConfig): Promise<WorkerMetadata[]> {
    const discovered: WorkerMetadata[] = [];

    // Note: In a real implementation, this would use glob to find files
    // and dynamically import them. For now, we provide a stub that
    // registers any workers that were registered via the static registry
    // (from decorators).

    // Register any workers from the static registry
    for (const [, workerClass] of WorkerRegistry.staticRegistry) {
      try {
        this.register(workerClass);
        const metadata = this.workers.get(workerClass.config.name);
        if (metadata) {
          metadata.sourcePath = 'static-registry';
          discovered.push(metadata);
        }
      } catch {
        // Ignore registration errors during discovery
        // (e.g., duplicate names from explicit registration)
      }
    }

    // In a full implementation, we would:
    // 1. Use glob to find files matching config.paths and config.pattern
    // 2. Dynamically import each file
    // 3. Find exported worker classes
    // 4. Register them

    // For now, log a warning if paths are provided but we can't process them
    if (config.paths.length > 0 && discovered.length === 0) {
      console.warn(
        '[WorkerRegistry] Auto-discovery is not fully implemented. ' +
          'Use explicit registration with registry.register() or registry.registerAll() ' +
          'for guaranteed compatibility with bundlers.'
      );
    }

    return discovered;
  }

  /**
   * Get worker metadata by name.
   *
   * @param name - Worker name
   * @returns Worker metadata or undefined if not found
   *
   * @example
   * ```typescript
   * const metadata = registry.get('email-send');
   * if (metadata) {
   *   console.log(metadata.config);
   * }
   * ```
   */
  get(name: string): WorkerMetadata | undefined {
    return this.workers.get(name);
  }

  /**
   * Resolve a worker instance by name.
   * Uses lazy instantiation via the WorkerFactory.
   *
   * @param name - Worker name
   * @returns Worker instance
   * @throws WorkerNotFoundError if worker is not registered
   *
   * @example
   * ```typescript
   * const worker = registry.resolve('email-send');
   * await worker.execute(data, context);
   * ```
   */
  resolve<TData = unknown, TResult = unknown>(
    name: string
  ): BaseWorker<TData, TResult> {
    const metadata = this.workers.get(name);
    if (!metadata) {
      throw new WorkerNotFoundError(name);
    }

    // Use factory for lazy instantiation
    const instance = this.factory.create<BaseWorker<TData, TResult>>(metadata);

    // Cache instance in metadata for singleton workers
    if (metadata.config.singleton !== false) {
      metadata.instance = instance;
    }

    return instance;
  }

  /**
   * Check if a worker is registered.
   *
   * @param name - Worker name
   * @returns True if registered
   */
  has(name: string): boolean {
    return this.workers.has(name);
  }

  /**
   * Get all registered worker names.
   *
   * @returns Array of worker names
   */
  names(): string[] {
    return Array.from(this.workers.keys());
  }

  /**
   * Get all registered worker metadata.
   *
   * @returns Array of worker metadata
   */
  all(): WorkerMetadata[] {
    return Array.from(this.workers.values());
  }

  /**
   * Iterate over all registered workers.
   *
   * @returns Iterator of [name, metadata] pairs
   */
  entries(): IterableIterator<[string, WorkerMetadata]> {
    return this.workers.entries();
  }

  /**
   * Get the number of registered workers.
   */
  get size(): number {
    return this.workers.size;
  }

  /**
   * Validate all registered workers.
   * Returns an array of configuration errors.
   *
   * @returns Array of configuration errors (empty if all valid)
   */
  validate(): ConfigurationError[] {
    const errors: ConfigurationError[] = [];

    for (const [name, metadata] of this.workers) {
      // Check that at least one strategy is enabled
      const { config } = metadata;
      const hasStrategy =
        config.memory?.enabled !== false ||
        config.queue?.enabled !== false ||
        config.cron?.enabled !== false ||
        config.event?.enabled !== false;

      if (
        !config.memory &&
        !config.queue &&
        !config.cron &&
        !config.event
      ) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has no execution strategies configured`,
            { name }
          )
        );
      } else if (!hasStrategy) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has all strategies disabled`,
            { name }
          )
        );
      }

      // Validate cron schedule if present
      if (config.cron?.enabled !== false && config.cron?.schedule) {
        // Basic cron validation (5 or 6 fields)
        const parts = config.cron.schedule.trim().split(/\s+/);
        if (parts.length < 5 || parts.length > 6) {
          errors.push(
            new ConfigurationError(
              `Worker "${name}" has invalid cron schedule: expected 5-6 fields`,
              { name, schedule: config.cron.schedule }
            )
          );
        }
      }

      // Validate event topic if present
      if (config.event?.enabled !== false && config.event && !config.event.topic) {
        errors.push(
          new ConfigurationError(
            `Worker "${name}" has event strategy but no topic configured`,
            { name }
          )
        );
      }
    }

    return errors;
  }

  /**
   * Clear all registered workers.
   * Useful for testing.
   */
  clear(): void {
    this.workers.clear();
  }

  /**
   * Get the worker factory.
   */
  getFactory(): WorkerFactoryInterface {
    return this.factory;
  }

  // ============================================================================
  // Static Registration (for decorators)
  // ============================================================================

  /**
   * Register a worker class statically.
   * Used by decorators to register workers before JobRunner initialization.
   *
   * @param workerClass - Worker class to register
   */
  static registerClass(workerClass: WorkerClass): void {
    const cls = workerClass as { name?: string; config?: { name: string } };
    if (!isWorkerClass(workerClass)) {
      throw new ConfigurationError(
        'Invalid worker class: must have a static config property with a name',
        { className: cls.name ?? 'unknown' }
      );
    }

    validateWorkerName(workerClass.config.name);
    WorkerRegistry.staticRegistry.set(workerClass.config.name, workerClass);
  }

  /**
   * Get all statically registered worker classes.
   */
  static getStaticRegistry(): Map<string, WorkerClass> {
    return new Map(WorkerRegistry.staticRegistry);
  }

  /**
   * Clear the static registry.
   * Useful for testing.
   */
  static clearStaticRegistry(): void {
    WorkerRegistry.staticRegistry.clear();
  }
}
