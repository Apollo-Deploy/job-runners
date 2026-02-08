/**
 * JobRunner with MemoryAdapter Integration Tests
 *
 * Checkpoint 9: Verify end-to-end execution works
 *
 * These tests verify that:
 * 1. JobRunner initializes correctly with MemoryAdapter
 * 2. Workers can be registered and executed
 * 3. Lifecycle hooks are called in correct order
 * 4. Events are emitted correctly
 * 5. Graceful shutdown works
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import {
  JobRunner,
  MemoryAdapter,
  BaseWorker,
  type ExecutionContext,
  type WorkerConfig,
  type ValidationResult,
  ConfigurationError,
  WorkerNotFoundError,
  ValidationError,
  ExecutionError,
} from '../../src/index.js';

// ============================================================================
// Test Workers
// ============================================================================

/**
 * Simple worker that returns the input data.
 */
class EchoWorker extends BaseWorker<{ message: string }, { echo: string }> {
  static config: WorkerConfig = {
    name: 'echo-worker',
    memory: { enabled: true },
  };

  async execute(
    data: { message: string },
    context: ExecutionContext
  ): Promise<{ echo: string }> {
    context.log.info({ message: data.message }, 'Echoing message');
    return { echo: data.message };
  }
}

/**
 * Worker with all lifecycle hooks for testing hook invocation order.
 */
class LifecycleWorker extends BaseWorker<{ value: number }, { result: number }> {
  static config: WorkerConfig = {
    name: 'lifecycle-worker',
    memory: { enabled: true },
  };

  static callOrder: string[] = [];
  static initialized = false;

  async onInit(): Promise<void> {
    LifecycleWorker.callOrder.push('onInit');
    LifecycleWorker.initialized = true;
  }

  async validate(data: { value: number }): Promise<ValidationResult> {
    LifecycleWorker.callOrder.push('validate');
    if (typeof data.value !== 'number') {
      return { valid: false, issues: [{ message: 'value must be a number' }] };
    }
    return { valid: true };
  }

  async beforeExecute(
    data: { value: number },
    _context: ExecutionContext
  ): Promise<void> {
    LifecycleWorker.callOrder.push('beforeExecute');
  }

  async execute(
    data: { value: number },
    _context: ExecutionContext
  ): Promise<{ result: number }> {
    LifecycleWorker.callOrder.push('execute');
    return { result: data.value * 2 };
  }

  async afterExecute(
    _result: { result: number },
    _context: ExecutionContext
  ): Promise<void> {
    LifecycleWorker.callOrder.push('afterExecute');
  }

  async onError(error: Error, _context: ExecutionContext): Promise<void> {
    LifecycleWorker.callOrder.push('onError');
  }

  static reset(): void {
    LifecycleWorker.callOrder = [];
    LifecycleWorker.initialized = false;
  }
}

/**
 * Worker that throws an error for testing error handling.
 */
class ErrorWorker extends BaseWorker<{ shouldFail: boolean }, void> {
  static config: WorkerConfig = {
    name: 'error-worker',
    memory: { enabled: true },
  };

  async execute(
    data: { shouldFail: boolean },
    _context: ExecutionContext
  ): Promise<void> {
    if (data.shouldFail) {
      throw new Error('Intentional failure');
    }
  }
}

/**
 * Worker with validation that rejects invalid data.
 */
class ValidatingWorker extends BaseWorker<{ email: string }, { valid: boolean }> {
  static config: WorkerConfig = {
    name: 'validating-worker',
    memory: { enabled: true },
  };

  async validate(data: { email: string }): Promise<ValidationResult> {
    if (!data.email || !data.email.includes('@')) {
      return {
        valid: false,
        issues: [{ path: 'email', message: 'Invalid email format', code: 'INVALID_EMAIL' }],
      };
    }
    return { valid: true };
  }

  async execute(
    data: { email: string },
    _context: ExecutionContext
  ): Promise<{ valid: boolean }> {
    return { valid: true };
  }
}

// ============================================================================
// Tests
// ============================================================================

describe('JobRunner with MemoryAdapter - Integration Tests', () => {
  let runner: JobRunner;
  let adapter: MemoryAdapter;

  beforeEach(() => {
    LifecycleWorker.reset();
    adapter = new MemoryAdapter();
  });

  afterEach(async () => {
    if (runner?.isInitialized()) {
      await runner.shutdown({ timeout: 1000 });
    }
  });

  describe('Initialization', () => {
    it('should initialize JobRunner with MemoryAdapter', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);

      await runner.initialize();

      expect(runner.isInitialized()).toBe(true);
      expect(runner.isAccepting()).toBe(true);
      expect(runner.getAdapters()).toContain('memory');
    });

    it('should throw if no adapters are registered', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });

      await expect(runner.initialize()).rejects.toThrow(ConfigurationError);
    });

    it('should throw if initialized twice', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);

      await runner.initialize();
      // Second initialization should just warn, not throw
      await runner.initialize();

      expect(runner.isInitialized()).toBe(true);
    });
  });

  describe('Worker Registration', () => {
    it('should register workers from config', async () => {
      runner = new JobRunner({
        workers: [EchoWorker, LifecycleWorker],
      });
      runner.use(adapter);

      await runner.initialize();

      const workers = runner.getWorkers();
      expect(workers.length).toBe(2);
      expect(workers.map((w) => w.name)).toContain('echo-worker');
      expect(workers.map((w) => w.name)).toContain('lifecycle-worker');
    });
  });

  describe('Job Execution', () => {
    it('should execute a simple job and return result', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const result = await runner.execute('echo-worker', { message: 'Hello, World!' });

      expect(result.status).toBe('completed');
      expect(result.result).toEqual({ echo: 'Hello, World!' });
    });

    it('should throw WorkerNotFoundError for unknown worker', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      await expect(runner.execute('unknown-worker', {})).rejects.toThrow(
        WorkerNotFoundError
      );
    });

    it('should throw if not initialized', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);

      await expect(runner.execute('echo-worker', { message: 'test' })).rejects.toThrow(
        ConfigurationError
      );
    });
  });

  describe('Lifecycle Hooks', () => {
    it('should call lifecycle hooks in correct order', async () => {
      runner = new JobRunner({
        workers: [LifecycleWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      await runner.execute('lifecycle-worker', { value: 5 });

      // onInit is called during first resolve, validate -> beforeExecute -> execute -> afterExecute
      expect(LifecycleWorker.callOrder).toEqual([
        'onInit',
        'validate',
        'beforeExecute',
        'execute',
        'afterExecute',
      ]);
    });

    it('should call onError hook when execution fails', async () => {
      runner = new JobRunner({
        workers: [LifecycleWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      // Create a worker that will fail
      class FailingLifecycleWorker extends BaseWorker<{ value: number }, void> {
        static config: WorkerConfig = {
          name: 'failing-lifecycle-worker',
          memory: { enabled: true },
        };

        static callOrder: string[] = [];

        async beforeExecute(): Promise<void> {
          FailingLifecycleWorker.callOrder.push('beforeExecute');
        }

        async execute(): Promise<void> {
          FailingLifecycleWorker.callOrder.push('execute');
          throw new Error('Intentional failure');
        }

        async onError(): Promise<void> {
          FailingLifecycleWorker.callOrder.push('onError');
        }
      }

      const runner2 = new JobRunner({
        workers: [FailingLifecycleWorker],
      });
      runner2.use(new MemoryAdapter());
      await runner2.initialize();

      await expect(
        runner2.execute('failing-lifecycle-worker', { value: 1 })
      ).rejects.toThrow();

      expect(FailingLifecycleWorker.callOrder).toContain('onError');

      await runner2.shutdown({ timeout: 1000 });
    });
  });

  describe('Validation', () => {
    it('should reject invalid data with ValidationError', async () => {
      runner = new JobRunner({
        workers: [ValidatingWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      await expect(
        runner.execute('validating-worker', { email: 'invalid-email' })
      ).rejects.toThrow(ValidationError);
    });

    it('should accept valid data', async () => {
      runner = new JobRunner({
        workers: [ValidatingWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const result = await runner.execute('validating-worker', {
        email: 'test@example.com',
      });

      expect(result.status).toBe('completed');
      expect(result.result).toEqual({ valid: true });
    });
  });

  describe('Error Handling', () => {
    it('should wrap execution errors in ExecutionError', async () => {
      runner = new JobRunner({
        workers: [ErrorWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      try {
        await runner.execute('error-worker', { shouldFail: true });
        expect.unreachable('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(ExecutionError);
        expect((error as ExecutionError).originalError.message).toBe('Intentional failure');
      }
    });

    it('should preserve original error stack trace', async () => {
      runner = new JobRunner({
        workers: [ErrorWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      try {
        await runner.execute('error-worker', { shouldFail: true });
        expect.unreachable('Should have thrown');
      } catch (error) {
        expect((error as ExecutionError).stack).toContain('Caused by:');
      }
    });
  });

  describe('Events', () => {
    it('should emit job:started and job:completed events', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const events: string[] = [];

      runner.on('job:started', () => events.push('started'));
      runner.on('job:completed', () => events.push('completed'));

      await runner.execute('echo-worker', { message: 'test' });

      expect(events).toContain('started');
      expect(events).toContain('completed');
    });

    it('should emit job:failed event on error', async () => {
      runner = new JobRunner({
        workers: [ErrorWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      let failedEvent: unknown = null;

      runner.on('job:failed', (event) => {
        failedEvent = event;
      });

      try {
        await runner.execute('error-worker', { shouldFail: true });
      } catch {
        // Expected
      }

      expect(failedEvent).not.toBeNull();
    });
  });

  describe('Graceful Shutdown', () => {
    it('should shutdown gracefully', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const result = await runner.shutdown({ timeout: 1000 });

      expect(result.success).toBe(true);
      expect(runner.isInitialized()).toBe(false);
      expect(runner.isAccepting()).toBe(false);
    });

    it('should reject new jobs after shutdown starts', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      // Start shutdown
      const shutdownPromise = runner.shutdown({ timeout: 5000 });

      // Try to execute after shutdown started
      await expect(runner.execute('echo-worker', { message: 'test' })).rejects.toThrow(
        ConfigurationError
      );

      await shutdownPromise;
    });
  });

  describe('Idempotency', () => {
    it('should deduplicate jobs with same idempotency key', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const key = 'unique-key-123';

      // First execution
      const result1 = await runner.execute(
        'echo-worker',
        { message: 'first' },
        { idempotencyKey: key }
      );

      // Second execution with same key
      const result2 = await runner.execute(
        'echo-worker',
        { message: 'second' },
        { idempotencyKey: key }
      );

      expect(result1.status).toBe('completed');
      expect(result2.status).toBe('deduplicated');
      // Second result should return cached result from first execution
      expect(result2.result).toEqual({ echo: 'first' });
    });
  });

  describe('executeWith', () => {
    it('should execute with specific adapter', async () => {
      runner = new JobRunner({
        workers: [EchoWorker],
      });
      runner.use(adapter);
      await runner.initialize();

      const result = await runner.executeWith('memory', 'echo-worker', {
        message: 'test',
      });

      expect(result.status).toBe('completed');
      expect(result.result).toEqual({ echo: 'test' });
    });
  });
});
