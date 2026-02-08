/**
 * Integration tests for TestRunner
 *
 * Verifies that TestRunner correctly:
 * - Forces MemoryAdapter usage
 * - Supports ExecutionContext mocking
 * - Tracks execution history
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { TestRunner, BaseWorker, type ExecutionContext, type WorkerConfig } from '../../src/index.js';

// ============================================================================
// Test Workers
// ============================================================================

interface EchoData {
  message: string;
}

interface EchoResult {
  echoed: string;
  executionId: string;
  attemptNumber: number;
}

class EchoWorker extends BaseWorker<EchoData, EchoResult> {
  static config: WorkerConfig = {
    name: 'echo-worker',
    memory: { enabled: true },
  };

  async execute(data: EchoData, context: ExecutionContext): Promise<EchoResult> {
    return {
      echoed: data.message,
      executionId: context.executionId,
      attemptNumber: context.attemptNumber,
    };
  }
}

interface FailingData {
  shouldFail: boolean;
}

class FailingWorker extends BaseWorker<FailingData, void> {
  static config: WorkerConfig = {
    name: 'failing-worker',
    memory: { enabled: true },
  };

  async execute(data: FailingData): Promise<void> {
    if (data.shouldFail) {
      throw new Error('Intentional failure');
    }
  }
}

// ============================================================================
// Tests
// ============================================================================

describe('TestRunner Integration', () => {
  let runner: TestRunner;

  beforeEach(async () => {
    runner = new TestRunner({
      workers: [EchoWorker, FailingWorker],
    });
    await runner.initialize();
  });

  afterEach(async () => {
    await runner.shutdown();
  });

  describe('Basic Execution', () => {
    it('should execute a worker and return result', async () => {
      const result = await runner.executeAndWait<EchoData, EchoResult>('echo-worker', {
        message: 'Hello, World!',
      });

      expect(result.status).toBe('completed');
      expect(result.result?.echoed).toBe('Hello, World!');
    });

    it('should track execution in history', async () => {
      await runner.executeAndWait('echo-worker', { message: 'Test' });

      const history = runner.getExecutionHistory();
      expect(history).toHaveLength(1);
      expect(history[0]?.workerName).toBe('echo-worker');
      expect(history[0]?.status).toBe('completed');
    });

    it('should track failed executions in history', async () => {
      try {
        await runner.executeAndWait('failing-worker', { shouldFail: true });
      } catch {
        // Expected to fail
      }

      const history = runner.getExecutionHistory();
      expect(history).toHaveLength(1);
      expect(history[0]?.status).toBe('failed');
      // Error is wrapped in ExecutionError
      expect(history[0]?.error?.message).toContain('Intentional failure');
    });
  });

  describe('ExecutionContext Mocking', () => {
    it('should allow overriding metadata in context snapshot', async () => {
      await runner.executeAndWait(
        'echo-worker',
        { message: 'Test' },
        {
          contextOverrides: {
            metadata: { customField: 'customValue' },
          },
        }
      );

      const history = runner.getExecutionHistory();
      expect(history[0]?.context.metadata.customField).toBe('customValue');
    });

    it('should allow overriding trace context', async () => {
      const customTrace = {
        traceId: 'custom-trace-id',
        spanId: 'custom-span-id',
        sampled: true,
      };

      await runner.executeAndWait(
        'echo-worker',
        { message: 'Test' },
        {
          contextOverrides: {
            trace: customTrace,
          },
        }
      );

      const history = runner.getExecutionHistory();
      expect(history[0]?.context.trace.traceId).toBe('custom-trace-id');
    });
  });

  describe('Execution History', () => {
    it('should track multiple executions', async () => {
      await runner.executeAndWait('echo-worker', { message: 'First' });
      await runner.executeAndWait('echo-worker', { message: 'Second' });
      await runner.executeAndWait('echo-worker', { message: 'Third' });

      const history = runner.getExecutionHistory();
      expect(history).toHaveLength(3);
    });

    it('should filter history by worker name', async () => {
      await runner.executeAndWait('echo-worker', { message: 'Echo' });
      await runner.executeAndWait('failing-worker', { shouldFail: false });
      await runner.executeAndWait('echo-worker', { message: 'Echo again' });

      const echoHistory = runner.getExecutionHistoryFor('echo-worker');
      expect(echoHistory).toHaveLength(2);
    });

    it('should get last execution', async () => {
      await runner.executeAndWait('echo-worker', { message: 'First' });
      await runner.executeAndWait('echo-worker', { message: 'Last' });

      const last = runner.getLastExecution();
      expect(last?.data).toEqual({ message: 'Last' });
    });

    it('should clear execution history', async () => {
      await runner.executeAndWait('echo-worker', { message: 'Test' });
      expect(runner.getExecutionHistory()).toHaveLength(1);

      runner.clearExecutionHistory();
      expect(runner.getExecutionHistory()).toHaveLength(0);
    });

    it('should record execution duration', async () => {
      await runner.executeAndWait('echo-worker', { message: 'Test' });

      const history = runner.getExecutionHistory();
      expect(history[0]?.duration).toBeGreaterThanOrEqual(0);
      expect(history[0]?.startedAt).toBeInstanceOf(Date);
      expect(history[0]?.endedAt).toBeInstanceOf(Date);
    });
  });

  describe('Memory Adapter Enforcement', () => {
    it('should always use memory strategy', async () => {
      const result = await runner.executeAndWait('echo-worker', { message: 'Test' });

      // Memory adapter returns 'completed' status immediately
      expect(result.status).toBe('completed');

      // History should show memory strategy
      const history = runner.getExecutionHistory();
      expect(history[0]?.context.strategy).toBe('memory');
    });
  });

  describe('Introspection', () => {
    it('should return registered workers', () => {
      const workers = runner.getWorkers();
      expect(workers).toHaveLength(2);
      expect(workers.map((w) => w.name)).toContain('echo-worker');
      expect(workers.map((w) => w.name)).toContain('failing-worker');
    });

    it('should expose underlying JobRunner', () => {
      const jobRunner = runner.getJobRunner();
      expect(jobRunner).toBeDefined();
      expect(jobRunner.isInitialized()).toBe(true);
    });

    it('should expose MemoryAdapter', () => {
      const adapter = runner.getAdapter();
      expect(adapter).toBeDefined();
      expect(adapter.name).toBe('memory');
    });
  });

  describe('Mock Context Creation', () => {
    it('should create mock context with defaults', () => {
      const ctx = runner.createMockContext();

      expect(ctx.executionId).toBeDefined();
      expect(ctx.workerName).toBe('test-worker');
      expect(ctx.strategy).toBe('memory');
      expect(ctx.attemptNumber).toBe(1);
    });

    it('should create mock context with overrides', () => {
      const ctx = runner.createMockContext({
        executionId: 'custom-id',
        attemptNumber: 3,
        metadata: { key: 'value' },
      });

      expect(ctx.executionId).toBe('custom-id');
      expect(ctx.attemptNumber).toBe(3);
      expect(ctx.metadata.key).toBe('value');
    });
  });
});
