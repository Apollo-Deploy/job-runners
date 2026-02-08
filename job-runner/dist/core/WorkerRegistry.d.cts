import { DiscoveryConfig, WorkerMetadata } from '../types.cjs';
import { ConfigurationError } from '../errors.cjs';
import { WorkerClass, BaseWorker } from '../base/BaseWorker.cjs';
import { WorkerFactoryInterface } from './WorkerFactory.cjs';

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

/**
 * Validate a worker name against naming rules.
 *
 * @param name - Worker name to validate
 * @throws ConfigurationError if name is invalid
 */
declare function validateWorkerName(name: string): void;
/**
 * Check if a worker name is valid without throwing.
 *
 * @param name - Worker name to check
 * @returns True if valid, false otherwise
 */
declare function isValidWorkerName(name: string): boolean;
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
declare class WorkerRegistry {
    /** Map of worker name to metadata */
    private readonly workers;
    /** Worker factory for instantiation */
    private readonly factory;
    /** Static registry for decorator-based registration */
    private static readonly staticRegistry;
    /**
     * Create a new WorkerRegistry.
     *
     * @param factory - Worker factory for instantiation (default: DefaultWorkerFactory)
     */
    constructor(factory?: WorkerFactoryInterface);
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
    register(workerClass: WorkerClass | (new (...args: unknown[]) => unknown)): void;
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
    registerAll(workers: (WorkerClass | (new (...args: unknown[]) => unknown))[]): void;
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
    discover(config: DiscoveryConfig): Promise<WorkerMetadata[]>;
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
    get(name: string): WorkerMetadata | undefined;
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
    resolve<TData = unknown, TResult = unknown>(name: string): BaseWorker<TData, TResult>;
    /**
     * Check if a worker is registered.
     *
     * @param name - Worker name
     * @returns True if registered
     */
    has(name: string): boolean;
    /**
     * Get all registered worker names.
     *
     * @returns Array of worker names
     */
    names(): string[];
    /**
     * Get all registered worker metadata.
     *
     * @returns Array of worker metadata
     */
    all(): WorkerMetadata[];
    /**
     * Iterate over all registered workers.
     *
     * @returns Iterator of [name, metadata] pairs
     */
    entries(): IterableIterator<[string, WorkerMetadata]>;
    /**
     * Get the number of registered workers.
     */
    get size(): number;
    /**
     * Validate all registered workers.
     * Returns an array of configuration errors.
     *
     * @returns Array of configuration errors (empty if all valid)
     */
    validate(): ConfigurationError[];
    /**
     * Clear all registered workers.
     * Useful for testing.
     */
    clear(): void;
    /**
     * Get the worker factory.
     */
    getFactory(): WorkerFactoryInterface;
    /**
     * Register a worker class statically.
     * Used by decorators to register workers before JobRunner initialization.
     *
     * @param workerClass - Worker class to register
     */
    static registerClass(workerClass: WorkerClass): void;
    /**
     * Get all statically registered worker classes.
     */
    static getStaticRegistry(): Map<string, WorkerClass>;
    /**
     * Clear the static registry.
     * Useful for testing.
     */
    static clearStaticRegistry(): void;
}

export { WorkerRegistry, isValidWorkerName, validateWorkerName };
