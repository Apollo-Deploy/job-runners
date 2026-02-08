/**
 * Plugin registry implementation
 *
 * @packageDocumentation
 */

import type { JobRunner } from '../core/JobSystem.js';
import type { JobRunnerPlugin, PluginRegistry } from './types.js';
import { ConfigurationError } from '../errors.js';

/**
 * Default plugin registry implementation
 */
export class DefaultPluginRegistry implements PluginRegistry {
  private plugins = new Map<string, JobRunnerPlugin>();

  /**
   * Register a plugin
   */
  register(plugin: JobRunnerPlugin): void {
    if (this.plugins.has(plugin.name)) {
      throw new ConfigurationError(
        `Plugin "${plugin.name}" is already registered`,
        { pluginName: plugin.name }
      );
    }
    this.plugins.set(plugin.name, plugin);
  }

  /**
   * Get a plugin by name
   */
  get(name: string): JobRunnerPlugin | undefined {
    return this.plugins.get(name);
  }

  /**
   * Get all registered plugins
   */
  all(): JobRunnerPlugin[] {
    return Array.from(this.plugins.values());
  }

  /**
   * Initialize all plugins
   */
  async initializeAll(runner: JobRunner): Promise<void> {
    for (const plugin of this.plugins.values()) {
      await plugin.initialize(runner);
    }
  }

  /**
   * Shutdown all plugins
   */
  async shutdownAll(): Promise<void> {
    // Shutdown in reverse order
    const plugins = Array.from(this.plugins.values()).reverse();
    for (const plugin of plugins) {
      if (plugin.shutdown) {
        await plugin.shutdown();
      }
    }
  }
}

/**
 * Create a new plugin registry
 */
export function createPluginRegistry(): PluginRegistry {
  return new DefaultPluginRegistry();
}
