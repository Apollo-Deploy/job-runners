# @apollo-deploy/job-runner-event

Event adapter for `@apollo-deploy/job-runner` - Event-driven execution strategy.

## Overview

The EventAdapter enables reactive job execution by subscribing workers to event topics. When an event is emitted to a topic, all workers subscribed to that topic are automatically executed with the event data as their input.

## Features

- **Topic-based subscriptions**: Workers subscribe to specific event topics
- **Automatic execution**: Events trigger worker execution automatically
- **Serialization support**: Event data is serialized/deserialized across boundaries
- **Graceful shutdown**: Proper cleanup of event listeners on shutdown
- **Zero external dependencies**: Uses the built-in EventBus from job-runner core

## Installation

```bash
npm install @apollo-deploy/job-runner-event
# or
bun add @apollo-deploy/job-runner-event
```

## Usage

### Define an Event-Driven Worker

```typescript
import { BaseWorker } from '@apollo-deploy/job-runner';

interface UserCreatedEvent {
  userId: string;
  email: string;
  createdAt: Date;
}

class SendWelcomeEmailWorker extends BaseWorker<UserCreatedEvent, void> {
  static config = {
    name: 'send-welcome-email',
    event: {
      topic: 'user:created',
    },
  };

  async execute(data: UserCreatedEvent, context: ExecutionContext): Promise<void> {
    context.log.info({ userId: data.userId }, 'Sending welcome email');
    // Send email logic here
  }
}
```

### Configure the Adapter

```typescript
import { JobRunner } from '@apollo-deploy/job-runner';
import { EventAdapter } from '@apollo-deploy/job-runner-event';

const runner = new JobRunner({
  workers: [SendWelcomeEmailWorker],
});

runner.use(new EventAdapter());

await runner.initialize();
```

### Emit Events

```typescript
// Emit an event to trigger the worker
await runner.execute('send-welcome-email', {
  userId: 'user-123',
  email: 'user@example.com',
  createdAt: new Date(),
});
```

## Configuration

```typescript
interface EventAdapterConfig {
  // No configuration options currently
  // The adapter uses the built-in EventBus
}
```

## How It Works

1. **Registration**: When a worker with `event.topic` config is registered, the adapter subscribes to that topic
2. **Dispatch**: When `dispatch()` is called, the adapter emits the event to the topic
3. **Execution**: All workers subscribed to the topic receive the event and execute
4. **Shutdown**: On shutdown, all event listeners are removed

## API Reference

### EventAdapter

```typescript
class EventAdapter implements ExecutionAdapter {
  readonly name = 'event';
  
  // Lifecycle
  initialize(config: AdapterConfig): Promise<void>;
  shutdown(): Promise<void>;
  stopAccepting(): void;
  getActiveExecutionCount(): number;
  whenIdle(): Promise<void>;
  
  // Worker registration
  register(metadata: WorkerMetadata): Promise<void>;
  
  // Job dispatch
  dispatch<TResult>(
    workerName: string,
    data: unknown,
    execute: () => Promise<ExecutionResult<TResult>>,
    options?: ExecutionOptions
  ): Promise<ExecutionResult<TResult>>;
  
  // Feature detection
  supports(feature: AdapterFeature): boolean;
}
```

### Supported Features

| Feature | Supported | Notes |
|---------|-----------|-------|
| events | ✅ | Core functionality |
| retry | ❌ | Events are fire-and-forget |
| idempotency | ❌ | Each event is unique |
| progress | ❌ | No progress tracking |
| delay | ❌ | Events are immediate |
| priority | ❌ | No priority queue |
| scheduling | ❌ | Use CronAdapter for scheduling |

## License

MIT
