/**
 * WorkerFactory - Factory for creating worker instances
 *
 * The factory pattern enables dependency injection support and controls
 * worker instantiation (singleton vs transient).
 *
 * @packageDocumentation
 */

import type { WorkerMetadata } from '../types.js';
import type { BaseWorker, WorkerClass } from '../base/BaseWorker.js';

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
export interface WorkerFactoryInterface {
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
export type InstantiationMode = 'singleton' | 'transient';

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
export class DefaultWorkerFactory implements WorkerFactoryInterface {
  /** Cache for singleton worker instances */
  private readonly instances = new Map<string, BaseWorker>();

  /** Initialization promises to prevent concurrent onInit calls */
  private readonly initPromises = new Map<string, Promise<void>>();

  /** Services to inject into workers */
  private readonly services: Record<string, unknown>;

  /**
   * Create a new DefaultWorkerFactory.
   *
   * @param options - Factory options
   * @param options.services - Services to inject into workers
   */
  constructor(options?: { services?: Record<string, unknown> }) {
    this.services = options?.services ?? {};
  }

  /**
   * Create a worker instance from metadata.
   *
   * For singleton workers (default), returns cached instance.
   * For transient workers, creates a new instance each time.
   *
   * @param metadata - Worker metadata
   * @returns Worker instance
   */
  create<T extends BaseWorker>(metadata: WorkerMetadata): T {
    const isSingleton = metadata.config.singleton !== false;

    if (isSingleton) {
      return this.getOrCreateSingleton<T>(metadata);
    }

    return this.createInstance<T>(metadata);
  }

  /**
   * Get or create a singleton worker instance.
   *
   * @param metadata - Worker metadata
   * @returns Cached or new worker instance
   */
  private getOrCreateSingleton<T extends BaseWorker>(
    metadata: WorkerMetadata
  ): T {
    const cached = this.instances.get(metadata.name);
    if (cached) {
      return cached as T;
    }

    const instance = this.createInstance<T>(metadata);
    this.instances.set(metadata.name, instance);
    return instance;
  }

  /**
   * Create a new worker instance.
   *
   * @param metadata - Worker metadata
   * @returns New worker instance
   */
  private createInstance<T extends BaseWorker>(metadata: WorkerMetadata): T {
    const WorkerClass = metadata.workerClass as WorkerClass;
    const instance = new WorkerClass() as T;

    // Inject services if available
    if (Object.keys(this.services).length > 0 && instance.setServices) {
      instance.setServices(this.services);
    }

    return instance;
  }

  /**
   * Initialize a worker instance by calling onInit().
   * Ensures onInit is only called once per singleton instance.
   *
   * @param metadata - Worker metadata
   * @param instance - Worker instance to initialize
   */
  async initialize(
    metadata: WorkerMetadata,
    instance: BaseWorker
  ): Promise<void> {
    if (!instance.onInit) {
      return;
    }

    const isSingleton = metadata.config.singleton !== false;

    if (isSingleton) {
      // For singletons, ensure onInit is only called once
      const existingPromise = this.initPromises.get(metadata.name);
      if (existingPromise) {
        return existingPromise;
      }

      const initPromise = instance.onInit();
      this.initPromises.set(metadata.name, initPromise);

      try {
        await initPromise;
      } catch (error) {
        // Remove failed init promise so it can be retried
        this.initPromises.delete(metadata.name);
        throw error;
      }
    } else {
      // For transient workers, always call onInit
      await instance.onInit();
    }
  }

  /**
   * Check if a worker instance has been created.
   *
   * @param name - Worker name
   * @returns True if instance exists
   */
  hasInstance(name: string): boolean {
    return this.instances.has(name);
  }

  /**
   * Clear all cached instances.
   * Useful for testing or shutdown.
   */
  clear(): void {
    this.instances.clear();
    this.initPromises.clear();
  }

  /**
   * Get the number of cached instances.
   */
  get instanceCount(): number {
    return this.instances.size;
  }
}
