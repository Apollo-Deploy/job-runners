# @apollo-deploy/job-runner-cron

Cron adapter for `@apollo-deploy/job-runner` - Scheduled execution strategy.

## Installation

```bash
npm install @apollo-deploy/job-runner-cron node-cron
```

## Usage

```typescript
import { JobRunner, BaseWorker } from '@apollo-deploy/job-runner';
import { CronAdapter } from '@apollo-deploy/job-runner-cron';

// Define a scheduled worker
class DailyReportWorker extends BaseWorker<void, void> {
  static config = {
    name: 'daily-report',
    cron: {
      schedule: '0 9 * * *', // Every day at 9 AM
      timezone: 'America/New_York',
      preventOverlap: true,
    },
  };

  async execute(_data: void, context: ExecutionContext): Promise<void> {
    context.log.info('Generating daily report...');
    // Generate report logic
  }
}

// Create adapter
const cronAdapter = new CronAdapter();

// Create JobRunner with Cron adapter
const runner = new JobRunner({
  workers: [DailyReportWorker],
});

runner.use(cronAdapter);

await runner.initialize();

// The worker will now execute automatically at 9 AM every day
// Manual execution is NOT allowed for cron workers
```

## Configuration

### Worker Configuration

```typescript
interface CronStrategyConfig {
  /** Whether this strategy is enabled (default: true when section exists) */
  enabled?: boolean;
  
  /** Cron expression (required) - standard cron format */
  schedule: string;
  
  /** Timezone (default: 'UTC') */
  timezone?: string;
  
  /** Prevent overlapping executions (default: true) */
  preventOverlap?: boolean;
}
```

### Cron Expression Format

Standard cron format with 5 fields:

```
┌───────────── minute (0 - 59)
│ ┌───────────── hour (0 - 23)
│ │ ┌───────────── day of month (1 - 31)
│ │ │ ┌───────────── month (1 - 12)
│ │ │ │ ┌───────────── day of week (0 - 6) (Sunday to Saturday)
│ │ │ │ │
* * * * *
```

Examples:
- `0 * * * *` - Every hour
- `0 9 * * *` - Every day at 9 AM
- `0 9 * * 1-5` - Every weekday at 9 AM
- `*/15 * * * *` - Every 15 minutes
- `0 0 1 * *` - First day of every month at midnight

## Features

- **Automatic Scheduling**: Workers are scheduled based on their cron configuration
- **Overlap Prevention**: Optionally skip scheduled runs if previous execution is still running
- **Timezone Support**: Schedule jobs in any timezone
- **Manual Execution Rejection**: Cron workers cannot be manually executed via `runner.execute()`

## Important Notes

1. **No Manual Execution**: Attempting to manually execute a cron-configured worker will throw a `ConfigurationError`. Cron workers are designed to run on schedule only.

2. **Overlap Prevention**: When `preventOverlap: true` (default), if a scheduled execution is triggered while a previous execution is still running, the new execution will be skipped.

3. **Graceful Shutdown**: On shutdown, all scheduled tasks are stopped and in-flight executions are allowed to complete.

## Peer Dependencies

- `node-cron` >= 3.0.0
