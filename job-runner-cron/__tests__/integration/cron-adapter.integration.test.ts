/**
 * Integration tests for CronAdapter
 *
 * Tests the CronAdapter implementation against the ExecutionAdapter interface.
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { CronAdapter, createCronAdapter } from '../../src/index.js';
import type {
  AdapterConfig,
  WorkerMetadata,
  WorkerConfig,
  Logger,
  Serializer,
  WorkerFactory,
} from '@apollo-deploy/job-runner';
import { ConfigurationError } from '@apollo-deploy/job-runner';

// Mock logger
const createMockLogger = (): Logger => ({
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
});

// Mock serializer
const createMockSerializer = (): Serializer => ({
  serialize: <T>(data: T) => data,
  deserialize: <T>(data: unknown) => data as T,
});

// Mock worker factory
const createMockFactory = (): WorkerFactory => ({
  create: <T>(metadata: WorkerMetadata) => {
    return {
      execute: async () => ({ result: 'test-result' }),
    } as T;
  },
});

// Mock middleware pipeline
const createMockMiddleware = () => ({
  execute: async () => ({ status: 'completed' as const, result: 'test-result' }),
});

// Create mock adapter config
const createMockAdapterConfig = (): AdapterConfig => ({
  registry: {},
  factory: createMockFactory(),
  serializer: createMockSerializer(),
  logger: createMockLogger(),
  middleware: createMockMiddleware(),
});

// Create mock worker metadata
const createMockWorkerMetadata = (
  name: string,
  cronConfig: WorkerConfig['cron']
): WorkerMetadata => ({
  name,
  config: {
    name,
    cron: cronConfig,
  },
  workerClass: class TestWorker {} as unknown as new (...args: unknown[]) => unknown,
});

describe('CronAdapter', () => {
  let adapter: CronAdapter;

  beforeEach(async () => {
    adapter = new CronAdapter();
    await adapter.initialize(createMockAdapterConfig());
  });

  afterEach(async () => {
    if (adapter.isInitialized()) {
      await adapter.shutdown();
    }
  });

  describe('initialization', () => {
    test('should initialize with default config', () => {
      expect(adapter.isInitialized()).toBe(true);
      expect(adapter.isAccepting()).toBe(true);
      expect(adapter.name).toBe('cron');
    });

    test('should initialize with custom config', async () => {
      const customAdapter = createCronAdapter({
        defaultTimezone: 'America/New_York',
        defaultPreventOverlap: false,
      });

      await customAdapter.initialize(createMockAdapterConfig());

      expect(customAdapter.isInitialized()).toBe(true);
      expect(customAdapter.getConfig().defaultTimezone).toBe('America/New_York');
      expect(customAdapter.getConfig().defaultPreventOverlap).toBe(false);

      await customAdapter.shutdown();
    });
  });

  describe('register', () => {
    test('should register a worker with valid cron schedule', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: '* * * * *', // Every minute
        timezone: 'UTC',
      });

      await adapter.register(metadata);

      expect(adapter.getScheduledWorkerCount()).toBe(1);
      const workerInfo = adapter.getScheduledWorker('test-worker');
      expect(workerInfo).toBeDefined();
      expect(workerInfo?.isRunning).toBe(false);
      expect(workerInfo?.skippedCount).toBe(0);
    });

    test('should throw ConfigurationError for missing schedule', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: '', // Empty schedule
      });

      await expect(adapter.register(metadata)).rejects.toThrow(ConfigurationError);
    });

    test('should throw ConfigurationError for invalid cron expression', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: 'invalid-cron-expression',
      });

      await expect(adapter.register(metadata)).rejects.toThrow(ConfigurationError);
    });

    test('should register multiple workers', async () => {
      const metadata1 = createMockWorkerMetadata('worker-1', {
        schedule: '0 * * * *', // Every hour
      });
      const metadata2 = createMockWorkerMetadata('worker-2', {
        schedule: '0 0 * * *', // Every day at midnight
      });

      await adapter.register(metadata1);
      await adapter.register(metadata2);

      expect(adapter.getScheduledWorkerCount()).toBe(2);
    });
  });

  describe('dispatch', () => {
    test('should throw ConfigurationError for manual execution', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: '* * * * *',
      });

      await adapter.register(metadata);

      await expect(
        adapter.dispatch('test-worker', {}, async () => ({
          status: 'completed' as const,
          result: 'test',
        }))
      ).rejects.toThrow(ConfigurationError);
    });

    test('should include worker name in error message', async () => {
      const metadata = createMockWorkerMetadata('my-cron-worker', {
        schedule: '* * * * *',
      });

      await adapter.register(metadata);

      try {
        await adapter.dispatch('my-cron-worker', {}, async () => ({
          status: 'completed' as const,
          result: 'test',
        }));
        expect.unreachable('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigurationError);
        expect((error as Error).message).toContain('my-cron-worker');
        expect((error as Error).message).toContain('Manual execution is not allowed');
      }
    });
  });

  describe('supports', () => {
    test('should support scheduling feature', () => {
      expect(adapter.supports('scheduling')).toBe(true);
    });

    test('should not support retry feature', () => {
      expect(adapter.supports('retry')).toBe(false);
    });

    test('should not support idempotency feature', () => {
      expect(adapter.supports('idempotency')).toBe(false);
    });

    test('should not support progress feature', () => {
      expect(adapter.supports('progress')).toBe(false);
    });

    test('should not support delay feature', () => {
      expect(adapter.supports('delay')).toBe(false);
    });

    test('should not support priority feature', () => {
      expect(adapter.supports('priority')).toBe(false);
    });

    test('should not support events feature', () => {
      expect(adapter.supports('events')).toBe(false);
    });
  });

  describe('shutdown', () => {
    test('should shutdown cleanly with no workers', async () => {
      await adapter.shutdown();

      expect(adapter.isInitialized()).toBe(false);
      expect(adapter.isAccepting()).toBe(false);
    });

    test('should stop all scheduled tasks on shutdown', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: '* * * * *',
      });

      await adapter.register(metadata);
      expect(adapter.getScheduledWorkerCount()).toBe(1);

      await adapter.shutdown();

      expect(adapter.getScheduledWorkerCount()).toBe(0);
    });

    test('should stop accepting new registrations after stopAccepting', async () => {
      adapter.stopAccepting();

      expect(adapter.isAccepting()).toBe(false);
    });
  });

  describe('active execution tracking', () => {
    test('should track active execution count', () => {
      expect(adapter.getActiveExecutionCount()).toBe(0);
    });

    test('should resolve whenIdle immediately when no active executions', async () => {
      const result = await Promise.race([
        adapter.whenIdle(),
        new Promise((resolve) => setTimeout(() => resolve('timeout'), 100)),
      ]);

      expect(result).toBeUndefined(); // whenIdle resolved first
    });
  });

  describe('overlap prevention', () => {
    test('should track skipped count when overlap prevention is enabled', async () => {
      const metadata = createMockWorkerMetadata('test-worker', {
        schedule: '* * * * *',
        preventOverlap: true,
      });

      await adapter.register(metadata);

      const workerInfo = adapter.getScheduledWorker('test-worker');
      expect(workerInfo?.skippedCount).toBe(0);
    });
  });
});

describe('createCronAdapter', () => {
  test('should create adapter with default config', () => {
    const adapter = createCronAdapter();
    expect(adapter).toBeInstanceOf(CronAdapter);
    expect(adapter.getConfig().defaultTimezone).toBe('UTC');
    expect(adapter.getConfig().defaultPreventOverlap).toBe(true);
  });

  test('should create adapter with custom config', () => {
    const adapter = createCronAdapter({
      defaultTimezone: 'Europe/London',
      defaultPreventOverlap: false,
    });

    expect(adapter.getConfig().defaultTimezone).toBe('Europe/London');
    expect(adapter.getConfig().defaultPreventOverlap).toBe(false);
  });
});
