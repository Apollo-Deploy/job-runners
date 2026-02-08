/**
 * @apollo-deploy/job-runner-testing
 *
 * Testing utilities for @apollo-deploy/job-runner.
 * Provides TestRunner with implicit MemoryAdapter for fast, isolated testing.
 *
 * @packageDocumentation
 */

export {
  TestRunner,
  createTestRunner,
  type TestRunnerConfig,
  type TestExecutionOptions,
  type ExecutionContextOverrides,
  type ExecutionHistoryEntry,
} from './TestRunner.js';

// Re-export commonly used types from core for convenience
export type {
  ExecutionContext,
  ExecutionResult,
  ExecutionOptions,
  WorkerConfig,
  WorkerMetadata,
  ValidationResult,
  ValidationIssue,
  TraceContext,
  Logger,
} from '@apollo-deploy/job-runner';

// Re-export BaseWorker for test worker definitions
export { BaseWorker } from '@apollo-deploy/job-runner';
