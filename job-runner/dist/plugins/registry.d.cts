import { JobRunner } from '../core/JobSystem.cjs';
import { PluginRegistry, JobRunnerPlugin } from './types.cjs';
import '../types.cjs';
import '../core/WorkerRegistry.cjs';
import '../errors.cjs';
import '../base/BaseWorker.cjs';
import '../core/WorkerFactory.cjs';
import '../core/EventBus.cjs';

/**
 * Plugin registry implementation
 *
 * @packageDocumentation
 */

/**
 * Default plugin registry implementation
 */
declare class DefaultPluginRegistry implements PluginRegistry {
    private plugins;
    /**
     * Register a plugin
     */
    register(plugin: JobRunnerPlugin): void;
    /**
     * Get a plugin by name
     */
    get(name: string): JobRunnerPlugin | undefined;
    /**
     * Get all registered plugins
     */
    all(): JobRunnerPlugin[];
    /**
     * Initialize all plugins
     */
    initializeAll(runner: JobRunner): Promise<void>;
    /**
     * Shutdown all plugins
     */
    shutdownAll(): Promise<void>;
}
/**
 * Create a new plugin registry
 */
declare function createPluginRegistry(): PluginRegistry;

export { DefaultPluginRegistry, createPluginRegistry };
