import { JobRunner } from '../core/JobSystem.cjs';
import '../types.cjs';
import '../core/WorkerRegistry.cjs';
import '../errors.cjs';
import '../base/BaseWorker.cjs';
import '../core/WorkerFactory.cjs';
import '../core/EventBus.cjs';

/**
 * Plugin system interfaces
 *
 * @packageDocumentation
 */

/**
 * Plugin interface for extending JobRunner functionality
 */
interface JobRunnerPlugin {
    /** Plugin name */
    name: string;
    /** Plugin version */
    version: string;
    /** Initialize the plugin */
    initialize(runner: JobRunner): Promise<void>;
    /** Cleanup on shutdown */
    shutdown?(): Promise<void>;
}
/**
 * Plugin registry for managing plugins
 */
interface PluginRegistry {
    /** Register a plugin */
    register(plugin: JobRunnerPlugin): void;
    /** Get a plugin by name */
    get(name: string): JobRunnerPlugin | undefined;
    /** Get all registered plugins */
    all(): JobRunnerPlugin[];
    /** Initialize all plugins */
    initializeAll(runner: JobRunner): Promise<void>;
    /** Shutdown all plugins */
    shutdownAll(): Promise<void>;
}

export type { JobRunnerPlugin, PluginRegistry };
