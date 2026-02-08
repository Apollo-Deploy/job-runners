/**
 * Integration tests for EventAdapter
 *
 * Tests the EventAdapter's core functionality including:
 * - Topic subscription
 * - Event dispatch
 * - Graceful shutdown with listener cleanup
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { EventAdapter, createEventAdapter } from '../../src/index.js';
import type {
  AdapterConfig,
  WorkerMetadata,
  WorkerConfig,
  ExecutionResult,
  Logger,
  Serializer,
  WorkerFactory,
} from '@apollo-deploy/job-runner';
import { JSONSerializer } from '@apollo-deploy/job-runner';

// Mock logger
const createMockLogger = (): Logger => ({
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
});

// Mock worker factory
const createMockFactory = (): WorkerFactory => ({
  create: <T>(metadata: WorkerMetadata): T => {
    return {
      execute: async () => ({ success: true }),
    } as T;
  },
});

// Mock middleware pipeline
const createMockMiddleware = () => ({
  execute: async () => ({ status: 'completed' as const }),
});

// Create adapter config
const createAdapterConfig = (overrides?: Partial<AdapterConfig>): AdapterConfig => ({
  registry: {},
  factory: createMockFactory(),
  serializer: new JSONSerializer(),
  logger: createMockLogger(),
  middleware: createMockMiddleware(),
  ...overrides,
});

// Create worker metadata
const createWorkerMetadata = (
  name: string,
  topic: string,
  overrides?: Partial<WorkerConfig>
): WorkerMetadata => ({
  name,
  config: {
    name,
    event: {
      topic,
      enabled: true,
    },
    ...overrides,
  },
  workerClass: class TestWorker {} as unknown as new (...args: unknown[]) => unknown,
});

describe('EventAdapter', () => {
  let adapter: EventAdapter;

  beforeEach(async () => {
    adapter = new EventAdapter();
    await adapter.initialize(createAdapterConfig());
  });

  afterEach(async () => {
    if (adapter.isInitialized()) {
      await adapter.shutdown();
    }
  });

  describe('initialization', () => {
    it('should initialize correctly', () => {
      expect(adapter.isInitialized()).toBe(true);
      expect(adapter.isAccepting()).toBe(true);
      expect(adapter.name).toBe('event');
    });

    it('should have zero subscriptions initially', () => {
      expect(adapter.getSubscriptionCount()).toBe(0);
    });
  });

  describe('worker registration', () => {
    it('should register a worker with event topic', async () => {
      const metadata = createWorkerMetadata('test-worker', 'test:topic');
      await adapter.register(metadata);

      expect(adapter.getSubscriptionCount()).toBe(1);
      expect(adapter.getSubscription('test-worker')).toEqual({ topic: 'test:topic' });
    });

    it('should register multiple workers with different topics', async () => {
      await adapter.register(createWorkerMetadata('worker-1', 'topic:one'));
      await adapter.register(createWorkerMetadata('worker-2', 'topic:two'));

      expect(adapter.getSubscriptionCount()).toBe(2);
      expect(adapter.getSubscription('worker-1')).toEqual({ topic: 'topic:one' });
      expect(adapter.getSubscription('worker-2')).toEqual({ topic: 'topic:two' });
    });

    it('should throw error for worker without event topic', async () => {
      const metadata: WorkerMetadata = {
        name: 'no-topic-worker',
        config: {
          name: 'no-topic-worker',
          // No event config
        },
        workerClass: class {} as unknown as new (...args: unknown[]) => unknown,
      };

      await expect(adapter.register(metadata)).rejects.toThrow(
        'Worker "no-topic-worker" is missing required event.topic configuration'
      );
    });
  });

  describe('event dispatch', () => {
    it('should dispatch event and return emitted status', async () => {
      const metadata = createWorkerMetadata('dispatch-worker', 'dispatch:topic');
      await adapter.register(metadata);

      let executeCalled = false;
      const result = await adapter.dispatch(
        'dispatch-worker',
        { message: 'test' },
        async () => {
          executeCalled = true;
          return { status: 'completed' as const, result: { success: true } };
        }
      );

      expect(result.status).toBe('emitted');
    });

    it('should throw error for unregistered worker', async () => {
      await expect(
        adapter.dispatch('unknown-worker', {}, async () => ({ status: 'completed' as const }))
      ).rejects.toThrow('Worker "unknown-worker" is not registered with EventAdapter');
    });

    it('should throw error when not accepting', async () => {
      const metadata = createWorkerMetadata('test-worker', 'test:topic');
      await adapter.register(metadata);

      adapter.stopAccepting();

      await expect(
        adapter.dispatch('test-worker', {}, async () => ({ status: 'completed' as const }))
      ).rejects.toThrow('EventAdapter is not accepting new events');
    });
  });

  describe('feature support', () => {
    it('should support events feature', () => {
      expect(adapter.supports('events')).toBe(true);
    });

    it('should not support retry feature', () => {
      expect(adapter.supports('retry')).toBe(false);
    });

    it('should not support idempotency feature', () => {
      expect(adapter.supports('idempotency')).toBe(false);
    });

    it('should not support progress feature', () => {
      expect(adapter.supports('progress')).toBe(false);
    });

    it('should not support delay feature', () => {
      expect(adapter.supports('delay')).toBe(false);
    });

    it('should not support priority feature', () => {
      expect(adapter.supports('priority')).toBe(false);
    });

    it('should not support scheduling feature', () => {
      expect(adapter.supports('scheduling')).toBe(false);
    });
  });

  describe('shutdown', () => {
    it('should cleanup subscriptions on shutdown', async () => {
      await adapter.register(createWorkerMetadata('worker-1', 'topic:one'));
      await adapter.register(createWorkerMetadata('worker-2', 'topic:two'));

      expect(adapter.getSubscriptionCount()).toBe(2);

      await adapter.shutdown();

      expect(adapter.isInitialized()).toBe(false);
      expect(adapter.getSubscriptionCount()).toBe(0);
    });

    it('should stop accepting after stopAccepting is called', () => {
      expect(adapter.isAccepting()).toBe(true);
      adapter.stopAccepting();
      expect(adapter.isAccepting()).toBe(false);
    });

    it('should report zero active executions when idle', () => {
      expect(adapter.getActiveExecutionCount()).toBe(0);
    });

    it('should resolve whenIdle immediately when no active executions', async () => {
      await adapter.whenIdle();
      // Should not hang
      expect(true).toBe(true);
    });
  });

  describe('factory function', () => {
    it('should create adapter with createEventAdapter', () => {
      const newAdapter = createEventAdapter();
      expect(newAdapter).toBeInstanceOf(EventAdapter);
    });

    it('should create adapter with config', () => {
      const newAdapter = createEventAdapter({ serializeData: false });
      expect(newAdapter.getConfig().serializeData).toBe(false);
    });
  });
});

describe('EventAdapter - Subscription Cleanup (Property 14)', () => {
  /**
   * Property 14: Event Adapter Subscription Cleanup
   *
   * For any EventAdapter that has registered workers, calling shutdown
   * should remove all event listeners, and subsequent events should not
   * trigger any workers.
   *
   * Validates: Requirements 8.6
   */

  it('should remove all listeners on shutdown', async () => {
    const adapter = new EventAdapter();
    await adapter.initialize(createAdapterConfig());

    // Register multiple workers
    await adapter.register(createWorkerMetadata('worker-1', 'topic:one'));
    await adapter.register(createWorkerMetadata('worker-2', 'topic:two'));
    await adapter.register(createWorkerMetadata('worker-3', 'topic:one')); // Same topic

    expect(adapter.getSubscriptionCount()).toBe(3);
    expect(adapter.getTopics().length).toBeGreaterThan(0);

    // Shutdown
    await adapter.shutdown();

    // Verify cleanup
    expect(adapter.getSubscriptionCount()).toBe(0);
    expect(adapter.getTopics().length).toBe(0);
    expect(adapter.isInitialized()).toBe(false);
  });

  it('should not trigger workers after shutdown', async () => {
    const adapter = new EventAdapter();
    await adapter.initialize(createAdapterConfig());

    let workerTriggered = false;
    const metadata = createWorkerMetadata('test-worker', 'test:topic');
    await adapter.register(metadata);

    // Shutdown first
    await adapter.shutdown();

    // Try to dispatch - should fail because adapter is not accepting
    await expect(
      adapter.dispatch('test-worker', {}, async () => {
        workerTriggered = true;
        return { status: 'completed' as const };
      })
    ).rejects.toThrow();

    expect(workerTriggered).toBe(false);
  });
});
