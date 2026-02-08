# @apollo-deploy/job-runner-bullmq

BullMQ adapter for `@apollo-deploy/job-runner` - Redis-backed queue execution strategy.

## Installation

```bash
npm install @apollo-deploy/job-runner-bullmq bullmq ioredis
```

## Usage

```typescript
import { JobRunner } from '@apollo-deploy/job-runner';
import { BullMQAdapter } from '@apollo-deploy/job-runner-bullmq';
import Redis from 'ioredis';

// Create Redis connection
const connection = new Redis({
  host: 'localhost',
  port: 6379,
  maxRetriesPerRequest: null, // Required for BullMQ
});

// Create adapter
const bullmqAdapter = new BullMQAdapter({
  connection,
  defaultQueueName: 'jobs',
});

// Create JobRunner with BullMQ adapter
const runner = new JobRunner({
  defaultStrategy: 'queue',
});

runner.use(bullmqAdapter);

await runner.initialize();

// Execute a job (returns immediately with jobId)
const result = await runner.execute('email-send', {
  to: 'user@example.com',
  subject: 'Hello',
});

console.log(result.jobId); // 'job-123'
console.log(result.status); // 'queued'
```

## Configuration

```typescript
interface BullMQAdapterConfig {
  /** Redis connection (ioredis instance or connection options) */
  connection: Redis | ConnectionOptions;
  
  /** Default queue name (default: 'default') */
  defaultQueueName?: string;
  
  /** Default job options */
  defaultJobOptions?: {
    attempts?: number;
    backoff?: { type: 'fixed' | 'exponential'; delay: number };
    removeOnComplete?: boolean | number;
    removeOnFail?: boolean | number;
  };
  
  /** Queue prefix (default: 'job-runner') */
  prefix?: string;
}
```

## Features

- **Async Dispatch**: Jobs are queued immediately, processed asynchronously
- **Retry Support**: Configurable retry with exponential backoff
- **Progress Tracking**: Real-time progress updates via `context.updateProgress()`
- **Delayed Jobs**: Schedule jobs to run after a delay
- **Priority Queues**: Higher priority jobs are processed first
- **Idempotency**: Deduplicate jobs using custom job IDs

## Peer Dependencies

- `bullmq` >= 5.0.0
- `ioredis` >= 5.0.0
