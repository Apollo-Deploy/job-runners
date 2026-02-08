import { JobRunner } from '../core/JobSystem.js';
import { PluginRegistry, JobRunnerPlugin } from './types.js';
import '../types.js';
import '../core/WorkerRegistry.js';
import '../errors.js';
import '../base/BaseWorker.js';
import '../core/WorkerFactory.js';
import '../core/EventBus.js';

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
