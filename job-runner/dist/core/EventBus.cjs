'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, key + "" , value);

// src/core/EventBus.ts
var EventBus = class {
  constructor() {
    __publicField(this, "listeners", /* @__PURE__ */ new Map());
  }
  /**
   * Subscribe to an event.
   *
   * @param event - The event name to subscribe to
   * @param listener - The callback function to invoke when the event is emitted
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bus.on('job:completed', (event) => {
   *   console.log(`Job completed: ${event.workerName}`);
   * });
   *
   * // Later, unsubscribe
   * unsubscribe();
   * ```
   */
  on(event, listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, /* @__PURE__ */ new Set());
    }
    const eventListeners = this.listeners.get(event);
    eventListeners.add(listener);
    return () => this.off(event, listener);
  }
  /**
   * Unsubscribe from an event.
   *
   * @param event - The event name to unsubscribe from
   * @param listener - The callback function to remove
   * @returns true if the listener was removed, false if it wasn't found
   *
   * @example
   * ```typescript
   * const handler = (event) => console.log(event);
   * bus.on('job:started', handler);
   *
   * // Later, unsubscribe
   * bus.off('job:started', handler);
   * ```
   */
  off(event, listener) {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners) {
      return false;
    }
    return eventListeners.delete(listener);
  }
  /**
   * Emit an event to all subscribed listeners.
   *
   * Listeners are invoked synchronously in the order they were registered.
   * Errors thrown by listeners are caught and logged but do not prevent
   * other listeners from being called.
   *
   * @param event - The event name to emit
   * @param data - The event data to pass to listeners
   *
   * @example
   * ```typescript
   * bus.emit('job:completed', {
   *   executionId: 'abc-123',
   *   workerName: 'send-email',
   *   strategy: 'memory',
   *   timestamp: new Date(),
   *   trace: { traceId: 'trace-1', spanId: 'span-1' },
   *   duration: 150,
   *   result: { sent: true },
   * });
   * ```
   */
  emit(event, data) {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners || eventListeners.size === 0) {
      return;
    }
    for (const listener of eventListeners) {
      try {
        listener(data);
      } catch (error) {
        console.error(`Error in event listener for '${event}':`, error);
      }
    }
  }
  /**
   * Subscribe to an event for a single emission only.
   *
   * The listener will be automatically removed after the first event.
   *
   * @param event - The event name to subscribe to
   * @param listener - The callback function to invoke once
   * @returns A function to unsubscribe before the event fires
   *
   * @example
   * ```typescript
   * bus.once('shutdown:completed', (result) => {
   *   console.log('Shutdown complete:', result.success);
   * });
   * ```
   */
  once(event, listener) {
    const wrappedListener = (data) => {
      this.off(event, wrappedListener);
      listener(data);
    };
    return this.on(event, wrappedListener);
  }
  /**
   * Remove all listeners for a specific event or all events.
   *
   * @param event - Optional event name. If omitted, removes all listeners for all events.
   *
   * @example
   * ```typescript
   * // Remove all listeners for a specific event
   * bus.removeAllListeners('job:completed');
   *
   * // Remove all listeners for all events
   * bus.removeAllListeners();
   * ```
   */
  removeAllListeners(event) {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }
  /**
   * Get the number of listeners for a specific event.
   *
   * @param event - The event name to check
   * @returns The number of listeners registered for the event
   *
   * @example
   * ```typescript
   * const count = bus.listenerCount('job:started');
   * console.log(`${count} listeners for job:started`);
   * ```
   */
  listenerCount(event) {
    return this.listeners.get(event)?.size ?? 0;
  }
  /**
   * Get all event names that have listeners.
   *
   * @returns Array of event names with at least one listener
   *
   * @example
   * ```typescript
   * const events = bus.eventNames();
   * console.log('Active events:', events);
   * ```
   */
  eventNames() {
    const names = [];
    for (const [event, listeners] of this.listeners) {
      if (listeners.size > 0) {
        names.push(event);
      }
    }
    return names;
  }
};
function createEventBus() {
  return new EventBus();
}

exports.EventBus = EventBus;
exports.createEventBus = createEventBus;
//# sourceMappingURL=EventBus.cjs.map
//# sourceMappingURL=EventBus.cjs.map