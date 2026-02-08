# Apollo Deploy Job Runner

A framework-agnostic TypeScript job execution system with pluggable adapters.

## Packages

| Package | Description |
| --- | --- |
| `@apollo-deploy/job-runner` | Core job runner |
| `@apollo-deploy/job-runner-bullmq` | Redis queue adapter (BullMQ) |
| `@apollo-deploy/job-runner-cron` | Cron scheduling adapter |
| `@apollo-deploy/job-runner-event` | Event-driven adapter |
| `@apollo-deploy/job-runner-testing` | Testing utilities (`TestRunner`) |

## Install

Core package:

```bash
npm install @apollo-deploy/job-runner
```

With adapters:

```bash
# BullMQ adapter
npm install @apollo-deploy/job-runner-bullmq bullmq ioredis

# Cron adapter
npm install @apollo-deploy/job-runner-cron node-cron

# Event adapter
npm install @apollo-deploy/job-runner-event

# Testing utilities
npm install -D @apollo-deploy/job-runner-testing
```

## Quick Start

```ts
import {
  JobRunner,
  BaseWorker,
  MemoryAdapter,
  type ExecutionContext,
  type WorkerConfig,
} from '@apollo-deploy/job-runner';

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
    return { sent: true };
  }
}

const runner = new JobRunner({
  workers: [EmailWorker],
  defaultStrategy: 'memory',
});

runner.use(new MemoryAdapter());

await runner.initialize();

const result = await runner.execute('email-send', {
  to: 'user@example.com',
  subject: 'Hello!',
});

console.log(result.status);
console.log(result.result);

await runner.shutdown();
```

## Server Example (`job.ts` + `server.ts`)

Use this pattern when you want a real HTTP server process that dispatches jobs.

`job.ts`

```ts
import {
  BaseWorker,
  type ExecutionContext,
  type ValidationResult,
  type WorkerConfig,
} from '@apollo-deploy/job-runner';

export interface SendWelcomeEmailJobData {
  to: string;
  name: string;
}

export interface SendWelcomeEmailJobResult {
  recipient: string;
  preview: string;
  processedAt: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SendWelcomeEmailJob extends BaseWorker<
  SendWelcomeEmailJobData,
  SendWelcomeEmailJobResult
> {
  static config: WorkerConfig = {
    name: 'send-welcome-email',
    memory: { enabled: true, concurrency: 10 },
    timeout: 5000,
  };

  async validate(data: SendWelcomeEmailJobData): Promise<ValidationResult> {
    const issues: NonNullable<ValidationResult['issues']> = [];

    if (!data.to || !data.to.includes('@')) {
      issues.push({ path: 'to', message: 'Expected a valid email address' });
    }

    if (!data.name || data.name.trim().length < 2) {
      issues.push({ path: 'name', message: 'Expected a name with at least 2 characters' });
    }

    return issues.length > 0 ? { valid: false, issues } : { valid: true };
  }

  async execute(
    data: SendWelcomeEmailJobData,
    context: ExecutionContext
  ): Promise<SendWelcomeEmailJobResult> {
    context.log.info({ to: data.to }, 'Processing welcome email job');
    await sleep(250);

    return {
      recipient: data.to,
      preview: `Hi ${data.name}, welcome to Apollo Deploy.`,
      processedAt: new Date().toISOString(),
    };
  }
}
```

`server.ts`

```ts
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { JobRunner, MemoryAdapter } from '@apollo-deploy/job-runner';
import { SendWelcomeEmailJob, type SendWelcomeEmailJobData } from './job';

const runner = new JobRunner({
  workers: [SendWelcomeEmailJob],
  defaultStrategy: 'memory',
});

runner.use(new MemoryAdapter({ concurrency: 25 }));

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? 'GET';
  const host = req.headers.host ?? 'localhost:3000';
  const url = new URL(req.url ?? '/', `http://${host}`);

  if (method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }

  if (method === 'POST' && url.pathname === '/jobs/send-welcome-email') {
    try {
      const body = (await readJsonBody(req)) as Partial<SendWelcomeEmailJobData>;
      const result = await runner.execute('send-welcome-email', {
        to: body.to ?? '',
        name: body.name ?? '',
      });
      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, 400, {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
}

async function start(): Promise<void> {
  await runner.initialize();

  const server = createServer((req, res) => void handleRequest(req, res));
  server.listen(3000, '0.0.0.0', () => {
    console.log('Listening on http://0.0.0.0:3000');
  });
}

start().catch((error) => {
  console.error('Startup failed', error);
  process.exit(1);
});
```

## Choose an Adapter

| Adapter | Strategy | Best For |
| --- | --- | --- |
| `MemoryAdapter` (core) | `memory` | Local development, simple workloads, unit tests |
| `BullMQAdapter` | `queue` | Production background jobs, retries, delayed jobs |
| `CronAdapter` | `cron` | Scheduled tasks |
| `EventAdapter` | `event` | Event-driven job dispatch |

## BullMQ Example

```ts
import { JobRunner } from '@apollo-deploy/job-runner';
import { BullMQAdapter } from '@apollo-deploy/job-runner-bullmq';
import Redis from 'ioredis';

const connection = new Redis({
  host: 'localhost',
  port: 6379,
  maxRetriesPerRequest: null,
});

const runner = new JobRunner({ defaultStrategy: 'queue' });
runner.use(
  new BullMQAdapter({
    connection,
    defaultQueueName: 'jobs',
  })
);

await runner.initialize();
```

## Cron Example

```ts
import { JobRunner, BaseWorker, type ExecutionContext } from '@apollo-deploy/job-runner';
import { CronAdapter } from '@apollo-deploy/job-runner-cron';

class DailyReportWorker extends BaseWorker<void, void> {
  static config = {
    name: 'daily-report',
    cron: {
      schedule: '0 9 * * *',
      timezone: 'America/New_York',
    },
  };

  async execute(_data: void, _context: ExecutionContext): Promise<void> {}
}

const runner = new JobRunner({ workers: [DailyReportWorker] });
runner.use(new CronAdapter());
await runner.initialize();
```

## Event Example

```ts
import { JobRunner, BaseWorker, type ExecutionContext } from '@apollo-deploy/job-runner';
import { EventAdapter } from '@apollo-deploy/job-runner-event';

class UserCreatedWorker extends BaseWorker<{ userId: string }, void> {
  static config = {
    name: 'user-created-worker',
    event: { topic: 'user:created' },
  };

  async execute(data: { userId: string }, _context: ExecutionContext): Promise<void> {
    console.log(data.userId);
  }
}

const runner = new JobRunner({ workers: [UserCreatedWorker] });
runner.use(new EventAdapter());
await runner.initialize();
```

## Testing

```ts
import { TestRunner } from '@apollo-deploy/job-runner-testing';

const runner = new TestRunner({ workers: [/* your workers */] });
await runner.initialize();

const result = await runner.executeAndWait('worker-name', { foo: 'bar' });
console.log(result.status);

await runner.shutdown();
```

## Per-Package Docs

- `job-runner/README.md`
- `job-runner-bullmq/README.md`
- `job-runner-cron/README.md`
- `job-runner-event/README.md`
- `job-runner-testing/README.md`
