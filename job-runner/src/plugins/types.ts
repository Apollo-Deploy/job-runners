/**
 * Plugin system interfaces
 *
 * @packageDocumentation
 */

import type { JobRunner } from '../core/JobSystem.js';

/**
 * Plugin interface for extending JobRunner functionality
 */
export interface JobRunnerPlugin {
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
export interface PluginRegistry {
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
