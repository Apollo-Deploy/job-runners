'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, key + "" , value);

// src/errors.ts
var ErrorCodes = {
  CONFIGURATION_ERROR: "CONFIGURATION_ERROR"};
var JobRunnerError = class extends Error {
  /**
   * Create a new JobRunnerError.
   *
   * @param message - Human-readable error message
   * @param code - Machine-readable error code
   * @param context - Additional context for debugging
   */
  constructor(message, code, context) {
    super(message);
    this.code = code;
    this.context = context;
    this.name = "JobRunnerError";
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
  /**
   * Convert error to a plain object for serialization.
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      context: this.context,
      stack: this.stack
    };
  }
};
var ConfigurationError = class extends JobRunnerError {
  constructor(message, details) {
    super(message, ErrorCodes.CONFIGURATION_ERROR, details);
    this.name = "ConfigurationError";
  }
};

// src/plugins/registry.ts
var DefaultPluginRegistry = class {
  constructor() {
    __publicField(this, "plugins", /* @__PURE__ */ new Map());
  }
  /**
   * Register a plugin
   */
  register(plugin) {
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
  get(name) {
    return this.plugins.get(name);
  }
  /**
   * Get all registered plugins
   */
  all() {
    return Array.from(this.plugins.values());
  }
  /**
   * Initialize all plugins
   */
  async initializeAll(runner) {
    for (const plugin of this.plugins.values()) {
      await plugin.initialize(runner);
    }
  }
  /**
   * Shutdown all plugins
   */
  async shutdownAll() {
    const plugins = Array.from(this.plugins.values()).reverse();
    for (const plugin of plugins) {
      if (plugin.shutdown) {
        await plugin.shutdown();
      }
    }
  }
};
function createPluginRegistry() {
  return new DefaultPluginRegistry();
}

exports.DefaultPluginRegistry = DefaultPluginRegistry;
exports.createPluginRegistry = createPluginRegistry;
//# sourceMappingURL=registry.cjs.map
//# sourceMappingURL=registry.cjs.map