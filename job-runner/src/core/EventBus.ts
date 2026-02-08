/**
 * Typed EventBus for job lifecycle events.
 *
 * Provides a type-safe event emitter for job execution lifecycle events.
 * Zero external dependencies - uses native EventTarget or custom implementation.
 *
 * @packageDocumentation
 */

import type {
  JobRunnerEvents,
  JobQueuedEvent,
  JobStartedEvent,
  JobCompletedEvent,
  JobFailedEvent,
  JobStalledEvent,
  ShutdownResult,
  ExecutionStrategy,
} from '../types.js';

// ============================================================================
// Event Listener Types
// ============================================================================

/**
 * Type-safe event listener function.
 */
export type EventListener<T> = (event: T) => void;

/**
 * Internal listener storage type.
 * Uses unknown to avoid complex generic constraints while maintaining type safety at the API level.
 */
type ListenerStorage = Map<keyof JobRunnerEvents, Set<EventListener<unknown>>>;

// ============================================================================
// EventBus Class
// ============================================================================

/**
 * Type-safe event bus for job runner lifecycle events.
 *
 * Supports the following events:
 * - `job:queued` - Emitted when a job is queued for execution
 * - `job:started` - Emitted when job execution begins
 * - `job:completed` - Emitted when job execution completes successfully
 * - `job:failed` - Emitted when job execution fails
 * - `job:stalled` - Emitted when a job becomes stalled
 * - `worker:registered` - Emitted when a worker is registered
 * - `adapter:initialized` - Emitted when an adapter is initialized
 * - `shutdown:started` - Emitted when shutdown begins
 * - `shutdown:completed` - Emitted when shutdown completes
 *
 * @example Basic Usage
 * ```typescript
 * import { EventBus } from '@apollo-deploy/job-runner';
 *
 * const bus = new EventBus();
 *
 * // Subscribe to events
 * bus.on('job:started', (event) => {
 *   console.log(`Job ${event.workerName} started`);
 * });
 *
 * bus.on('job:completed', (event) => {
 *   console.log(`Job ${event.workerName} completed in ${event.duration}ms`);
 * });
 *
 * // Emit events
 * bus.emit('job:started', {
 *   executionId: 'abc-123',
 *   workerName: 'send-email',
 *   strategy: 'memory',
 *   timestamp: new Date(),
 *   trace: { traceId: 'trace-1', spanId: 'span-1' },
 * });
 * ```
 *
 * @example With JobRunner
 * ```typescript
 * const runner = new JobRunner({ workers: [MyWorker] });
 *
 * // Subscribe to job events
 * runner.on('job:started', (event) => {
 *   metrics.increment('job.started', { worker: event.workerName });
 * });
 *
 * runner.on('job:completed', (event) => {
 *   metrics.histogram('job.duration', event.duration, {
 *     worker: event.workerName,
 *     strategy: event.strategy,
 *   });
 * });
 *
 * runner.on('job:failed', (event) => {
 *   if (!event.willRetry) {
 *     alerting.send(`Job ${event.workerName} failed permanently`, event.error);
 *   }
 * });
 *
 * // One-time subscription
 * runner.once('shutdown:completed', (result) => {
 *   console.log('Shutdown complete:', result.success);
 * });
 * ```
 *
 * @example Unsubscribing
 * ```typescript
 * // Method 1: Use returned unsubscribe function
 * const unsubscribe = bus.on('job:completed', handler);
 * unsubscribe(); // Remove listener
 *
 * // Method 2: Use off() method
 * bus.on('job:completed', handler);
 * bus.off('job:completed', handler);
 *
 * // Method 3: Remove all listeners
 * bus.removeAllListeners('job:completed'); // For specific event
 * bus.removeAllListeners(); // For all events
 * ```
 */
export class EventBus {
  private listeners: ListenerStorage = new Map();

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
  on<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }

    const eventListeners = this.listeners.get(event)!;
    eventListeners.add(listener as EventListener<unknown>);

    // Return unsubscribe function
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
  off<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): boolean {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners) {
      return false;
    }

    return eventListeners.delete(listener as EventListener<unknown>);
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
  emit<K extends keyof JobRunnerEvents>(event: K, data: JobRunnerEvents[K]): void {
    const eventListeners = this.listeners.get(event);
    if (!eventListeners || eventListeners.size === 0) {
      return;
    }

    for (const listener of eventListeners) {
      try {
        listener(data);
      } catch (error) {
        // Log error but don't prevent other listeners from being called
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
  once<K extends keyof JobRunnerEvents>(
    event: K,
    listener: EventListener<JobRunnerEvents[K]>
  ): () => void {
    const wrappedListener: EventListener<JobRunnerEvents[K]> = (data) => {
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
  removeAllListeners<K extends keyof JobRunnerEvents>(event?: K): void {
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
  listenerCount<K extends keyof JobRunnerEvents>(event: K): number {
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
  eventNames(): (keyof JobRunnerEvents)[] {
    const names: (keyof JobRunnerEvents)[] = [];
    for (const [event, listeners] of this.listeners) {
      if (listeners.size > 0) {
        names.push(event);
      }
    }
    return names;
  }
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Create a new EventBus instance.
 *
 * @returns A new EventBus instance
 *
 * @example
 * ```typescript
 * const bus = createEventBus();
 * bus.on('job:started', (event) => console.log(event));
 * ```
 */
export function createEventBus(): EventBus {
  return new EventBus();
}

// ============================================================================
// Re-export Event Types for Convenience
// ============================================================================

export type {
  JobRunnerEvents,
  JobQueuedEvent,
  JobStartedEvent,
  JobCompletedEvent,
  JobFailedEvent,
  JobStalledEvent,
  ShutdownResult,
  ExecutionStrategy,
};
