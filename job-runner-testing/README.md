# @apollo-deploy/job-runner-testing

Testing utilities for `@apollo-deploy/job-runner`. Provides a `TestRunner` class that implicitly uses the `MemoryAdapter` for fast, isolated testing of workers.

## Installation

```bash
npm install @apollo-deploy/job-runner-testing --save-dev
```

## Features

- **Implicit MemoryAdapter**: All executions use the in-memory adapter for fast, isolated tests
- **ExecutionContext Mocking**: Override context fields for testing edge cases
- **Execution History**: Track all executions for assertions
- **Synchronous Execution**: `executeAndWait()` for simple test assertions

## Usage

### Basic Usage

```typescript
import { TestRunner } from '@apollo-deploy/job-runner-testing';
import { EmailWorker } from './workers/email-worker';

describe('EmailWorker', () => {
  let runner: TestRunner;

  beforeEach(async () => {
    runner = new TestRunner({
      workers: [EmailWorker],
    });
    await runner.initialize();
  });

  afterEach(async () => {
    await runner.shutdown();
  });

  it('should send email', async () => {
    const result = await runner.executeAndWait('email-send', {
      to: 'user@example.com',
      subject: 'Test',
      body: 'Hello!',
    });

    expect(result.status).toBe('completed');
    expect(result.result?.sent).toBe(true);
  });
});
```

### Mocking ExecutionContext

```typescript
const result = await runner.executeAndWait(
  'email-send',
  { to: 'user@example.com' },
  {
    contextOverrides: {
      attemptNumber: 3,
      metadata: { retryReason: 'timeout' },
    },
  }
);
```

### Execution History

```typescript
await runner.execute('email-send', { to: 'user1@example.com' });
await runner.execute('email-send', { to: 'user2@example.com' });

const history = runner.getExecutionHistory();
expect(history).toHaveLength(2);
expect(history[0].workerName).toBe('email-send');
expect(history[0].status).toBe('completed');
```

### Clearing History

```typescript
runner.clearExecutionHistory();
expect(runner.getExecutionHistory()).toHaveLength(0);
```

## API

### TestRunner

#### Constructor Options

```typescript
interface TestRunnerConfig {
  workers?: (typeof BaseWorker)[];
  factory?: WorkerFactory;
  middleware?: JobMiddleware[];
  logger?: Logger;
}
```

#### Methods

- `initialize(): Promise<void>` - Initialize the test runner
- `shutdown(): Promise<void>` - Shutdown the test runner
- `execute<TData, TResult>(workerName, data, options?): Promise<ExecutionResult<TResult>>` - Execute a job (returns immediately)
- `executeAndWait<TData, TResult>(workerName, data, options?): Promise<ExecutionResult<TResult>>` - Execute and wait for completion
- `getExecutionHistory(): ExecutionHistoryEntry[]` - Get all execution history
- `clearExecutionHistory(): void` - Clear execution history
- `getWorkers(): WorkerMetadata[]` - Get registered workers

## License

MIT
