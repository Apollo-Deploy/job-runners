import { WorkerMetadata } from '../types.cjs';
import { BaseWorker } from '../base/BaseWorker.cjs';

/**
 * WorkerFactory - Factory for creating worker instances
 *
 * The factory pattern enables dependency injection support and controls
 * worker instantiation (singleton vs transient).
 *
 * @packageDocumentation
 */

/**
 * Factory interface for creating worker instances.
 *
 * Implementations can integrate with DI containers (Awilix, TSyringe, NestJS)
 * or provide custom instantiation logic.
 *
 * @example
 * ```typescript
 * // Custom factory with DI container
 * class ContainerWorkerFactory implements WorkerFactory {
 *   constructor(private container: DIContainer) {}
 *
 *   create<T extends BaseWorker>(metadata: WorkerMetadata): T {
 *     return this.container.resolve(metadata.workerClass) as T;
 *   }
 * }
 * ```
 */
interface WorkerFactoryInterface {
    /**
     * Create a worker instance from metadata.
     *
     * @param metadata - Worker metadata containing the class and configuration
     * @returns Worker instance
     */
    create<T extends BaseWorker>(metadata: WorkerMetadata): T;
}
/**
 * Instantiation mode for workers.
 */
type InstantiationMode = 'singleton' | 'transient';
/**
 * Default worker factory implementation.
 *
 * Features:
 * - Singleton mode: Reuses the same instance across executions (default)
 * - Transient mode: Creates a new instance for each execution
 * - Calls onInit() on first instantiation
 * - Supports services injection via setServices()
 *
 * @example
 * ```typescript
 * const factory = new DefaultWorkerFactory();
 *
 * // With services injection
 * const factory = new DefaultWorkerFactory({
 *   services: {
 *     emailService: new EmailService(),
 *     logger: console,
 *   },
 * });
 * ```
 */
declare class DefaultWorkerFactory implements WorkerFactoryInterface {
    /** Cache for singleton worker instances */
    private readonly instances;
    /** Initialization promises to prevent concurrent onInit calls */
    private readonly initPromises;
    /** Services to inject into workers */
    private readonly services;
    /**
     * Create a new DefaultWorkerFactory.
     *
     * @param options - Factory options
     * @param options.services - Services to inject into workers
     */
    constructor(options?: {
        services?: Record<string, unknown>;
    });
    /**
     * Create a worker instance from metadata.
     *
     * For singleton workers (default), returns cached instance.
     * For transient workers, creates a new instance each time.
     *
     * @param metadata - Worker metadata
     * @returns Worker instance
     */
    create<T extends BaseWorker>(metadata: WorkerMetadata): T;
    /**
     * Get or create a singleton worker instance.
     *
     * @param metadata - Worker metadata
     * @returns Cached or new worker instance
     */
    private getOrCreateSingleton;
    /**
     * Create a new worker instance.
     *
     * @param metadata - Worker metadata
     * @returns New worker instance
     */
    private createInstance;
    /**
     * Initialize a worker instance by calling onInit().
     * Ensures onInit is only called once per singleton instance.
     *
     * @param metadata - Worker metadata
     * @param instance - Worker instance to initialize
     */
    initialize(metadata: WorkerMetadata, instance: BaseWorker): Promise<void>;
    /**
     * Check if a worker instance has been created.
     *
     * @param name - Worker name
     * @returns True if instance exists
     */
    hasInstance(name: string): boolean;
    /**
     * Clear all cached instances.
     * Useful for testing or shutdown.
     */
    clear(): void;
    /**
     * Get the number of cached instances.
     */
    get instanceCount(): number;
}

export { DefaultWorkerFactory, type InstantiationMode, type WorkerFactoryInterface };
