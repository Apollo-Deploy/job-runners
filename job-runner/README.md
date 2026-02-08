# @apollo-deploy/job-runner

A framework-agnostic job execution system with pluggable execution strategies.

## Features

- **Strategy Agnosticism** - Workers define what to do, adapters define how to execute
- **Zero Core Dependencies** - Core package has no external runtime dependencies
- **Type Safety** - Full TypeScript generics throughout the execution chain
- **Middleware-First** - All execution passes through a composable middleware pipeline
- **Multiple Strategies** - Memory, Queue (BullMQ), Cron, and Event-driven execution

## Installation

```bash
npm install @apollo-deploy/job-runner
# or
bun add @apollo-deploy/job-runner
```

## Quick Start

```typescript
import {
  JobRunner,
  BaseWorker,
  MemoryAdapter,
  type ExecutionContext,
  type WorkerConfig,
} from '@apollo-deploy/job-runner';

// Define a worker
class EmailWorker extends BaseWorker<{ to: string; subject: string }, { sent: boolean }> {
  static config: WorkerConfig = {
    name: 'email-send',
    memory: { enabled: true },
    queue: { concurrency: 5, attempts: 3 },
  };

  async execute(
    data: { to: string; subject: string },
    context: ExecutionContext
  ): Promise<{ sent: boolean }> {
    context.log.info({ to: data.to }, 'Sending email');
    // Send email logic here
    return { sent: true };
  }
}

// Create and configure the runner
const runner = new JobRunner({
  workers: [EmailWorker],
  defaultStrategy: 'memory',
});

runner.use(new MemoryAdapter());

await runner.initialize();

// Execute a job
const result = await runner.execute('email-send', {
  to: 'user@example.com',
  subject: 'Hello!',
});

console.log(result.status); // 'completed'
console.log(result.result); // { sent: true }

// Graceful shutdown
await runner.shutdown();
```

## Execution Strategies

| Strategy | Adapter | Use Case |
|----------|---------|----------|
| `memory` | MemoryAdapter | Development, testing, simple workloads |
| `queue` | BullMQAdapter | Production background jobs (requires `@apollo-deploy/job-runner-bullmq`) |
| `cron` | CronAdapter | Scheduled tasks (requires `@apollo-deploy/job-runner-cron`) |
| `event` | EventAdapter | Event-driven execution (requires `@apollo-deploy/job-runner-event`) |

## Worker Lifecycle Hooks

Workers can implement optional lifecycle hooks:

```typescript
class MyWorker extends BaseWorker<InputData, OutputData> {
  static config: WorkerConfig = { name: 'my-worker', memory: {} };

  // Called once when worker is first instantiated
  async onInit(): Promise<void> {
    // Initialize resources
  }

  // Validate input data before execution
  async validate(data: InputData): Promise<ValidationResult> {
    if (!data.required) {
      return { valid: false, issues: [{ message: 'required field missing' }] };
    }
    return { valid: true };
  }

  // Called before execute
  async beforeExecute(data: InputData, context: ExecutionContext): Promise<void> {
    context.log.info('Starting execution');
  }

  // Main execution method (required)
  async execute(data: InputData, context: ExecutionContext): Promise<OutputData> {
    return { result: 'done' };
  }

  // Called after successful execution
  async afterExecute(result: OutputData, context: ExecutionContext): Promise<void> {
    context.log.info('Execution complete');
  }

  // Called on any error
  async onError(error: Error, context: ExecutionContext): Promise<void> {
    context.log.error({ error }, 'Execution failed');
  }
}
```

## Middleware

Add custom middleware for cross-cutting concerns:

```typescript
import type { JobMiddleware } from '@apollo-deploy/job-runner';

const rateLimitMiddleware: JobMiddleware = async (ctx, next) => {
  // Before execution
  await checkRateLimit(ctx.workerName);
  
  const result = await next();
  
  // After execution
  await recordUsage(ctx.workerName);
  
  return result;
};

runner.useMiddleware(rateLimitMiddleware);
```

## Events

Subscribe to job lifecycle events:

```typescript
runner.on('job:started', (event) => {
  console.log(`Job ${event.workerName} started`);
});

runner.on('job:completed', (event) => {
  console.log(`Job ${event.workerName} completed in ${event.duration}ms`);
});

runner.on('job:failed', (event) => {
  console.error(`Job ${event.workerName} failed:`, event.error);
});
```

## Package Exports

The package provides granular exports for tree-shaking:

```typescript
// Main entry point (includes everything)
import { JobRunner, BaseWorker, MemoryAdapter } from '@apollo-deploy/job-runner';

// Individual modules for smaller bundles
import { BaseWorker } from '@apollo-deploy/job-runner/base-worker';
import { JobRunner } from '@apollo-deploy/job-runner/job-runner';
import { MemoryAdapter } from '@apollo-deploy/job-runner/memory-adapter';
import { createExecutionContext } from '@apollo-deploy/job-runner/execution-context';
import { JSONSerializer } from '@apollo-deploy/job-runner/serializer';
import { WorkerRegistry } from '@apollo-deploy/job-runner/worker-registry';
import { EventBus } from '@apollo-deploy/job-runner/event-bus';
import { MiddlewarePipeline } from '@apollo-deploy/job-runner/middleware-pipeline';
import { tracingMiddleware, loggingMiddleware } from '@apollo-deploy/job-runner/middleware';

// Types only
import type { ExecutionContext, WorkerConfig } from '@apollo-deploy/job-runner/types';

// Errors only
import { JobRunnerError, ValidationError } from '@apollo-deploy/job-runner/errors';
```

## API Reference

### JobRunner

The main orchestrator for job execution.

```typescript
const runner = new JobRunner({
  workers: [MyWorker],           // Worker classes to register
  defaultStrategy: 'memory',     // Default execution strategy
  middleware: [customMiddleware], // Custom middleware
  logger: pinoLogger,            // Logger instance
});

// Register adapters
runner.use(new MemoryAdapter());

// Initialize (required before execution)
await runner.initialize();

// Execute jobs
const result = await runner.execute('worker-name', data, options);

// Force specific adapter
const result = await runner.executeWith('queue', 'worker-name', data);

// Graceful shutdown
await runner.shutdown({ timeout: 30000 });
```

### BaseWorker

Abstract base class for all workers.

```typescript
class MyWorker extends BaseWorker<TData, TResult> {
  static config: WorkerConfig = {
    name: 'my-worker',
    singleton: true,  // Reuse instance (default: true)
    memory: { concurrency: 10 },
    queue: { concurrency: 5, attempts: 3 },
    cron: { schedule: '0 * * * *' },
    event: { topic: 'my-topic' },
  };

  abstract execute(data: TData, context: ExecutionContext): Promise<TResult>;
}
```

### ExecutionContext

Context provided to workers during execution.

```typescript
interface ExecutionContext {
  executionId: string;      // Unique execution ID (UUID v4)
  workerName: string;       // Worker name
  attemptNumber: number;    // Current attempt (1-based)
  timestamp: Date;          // Execution start time
  strategy: ExecutionStrategy;
  log: Logger;              // Structured logger
  trace: TraceContext;      // Distributed tracing context
  metadata: Record<string, unknown>; // Mutable metadata
  updateProgress?(progress: number): Promise<void>;
}
```

### MemoryAdapter

In-process execution adapter with zero dependencies.

```typescript
const adapter = new MemoryAdapter({
  concurrency: 10,        // Max concurrent executions
  defaultAttempts: 3,     // Default retry attempts
  defaultRetryDelay: 1000, // Default retry delay (ms)
  idempotencyTTL: 3600000, // Idempotency cache TTL (ms)
});
```

## Bundle Size

- Core package: **~7KB** minified + gzipped
- Zero runtime dependencies
- Tree-shakeable exports

## License

MIT
