/**
 * Error Stack Preservation Property-Based Tests
 *
 * Property 9: Memory Adapter Error Propagation
 * *For any* error thrown during worker execution, the ExecutionError should wrap
 * the original error and preserve its stack trace via the `cause` property.
 *
 * Validates: Requirements 5.6, 14.2, 14.4
 *
 * This test uses fast-check to generate random errors and verifies that the
 * ExecutionError correctly preserves the original error's stack trace.
 */

import { describe, it, expect } from 'bun:test';
import fc from 'fast-check';
import {
  ExecutionError,
  JobRunnerError,
  WorkerNotFoundError,
  AdapterNotFoundError,
  ValidationError,
  ConfigurationError,
  TimeoutError,
  ShutdownError,
  RetrySignal,
  isJobRunnerError,
  isRetrySignal,
  isExecutionError,
  ErrorCodes,
} from '../../src/errors.js';
import type { ExecutionContext, ValidationIssue } from '../../src/types.js';

/**
 * Feature: universal-job-runner, Property 9: Memory Adapter Error Propagation
 *
 * For any error thrown during worker execution, the ExecutionError should:
 * 1. Wrap the original error
 * 2. Preserve the original stack trace via `cause`
 * 3. Include the original stack in its own stack trace
 * 4. Provide access to the original error via `originalError`
 */
describe('ExecutionError - Property 9: Memory Adapter Error Propagation', () => {
  // Minimal execution context for testing
  const createMockContext = (overrides?: Partial<ExecutionContext>) => ({
    executionId: 'test-execution-id',
    workerName: 'test-worker',
    attemptNumber: 1,
    strategy: 'memory' as const,
    ...overrides,
  });

  /**
   * Property: ExecutionError preserves original error via cause
   *
   * For any error, wrapping it in ExecutionError should preserve the original
   * error accessible via the `cause` property.
   */
  it('should preserve original error via cause property', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        (errorMessage, workerName) => {
          const originalError = new Error(errorMessage);
          const context = createMockContext({ workerName });

          const executionError = new ExecutionError(workerName, originalError, context);

          // cause should be the original error
          expect(executionError.cause).toBe(originalError);
          // originalError property should also reference it
          expect(executionError.originalError).toBe(originalError);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: ExecutionError stack includes original stack
   *
   * For any error with a stack trace, the ExecutionError's stack should
   * include "Caused by:" followed by the original stack.
   */
  it('should include original stack trace in ExecutionError stack', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        (errorMessage, workerName) => {
          const originalError = new Error(errorMessage);
          const context = createMockContext({ workerName });

          const executionError = new ExecutionError(workerName, originalError, context);

          // Stack should contain "Caused by:" marker
          expect(executionError.stack).toContain('Caused by:');
          // Stack should contain the original error's stack
          if (originalError.stack) {
            expect(executionError.stack).toContain(originalError.stack);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: ExecutionError message includes original message
   *
   * For any error, the ExecutionError message should include the original
   * error's message.
   */
  it('should include original error message in ExecutionError message', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        (errorMessage, workerName) => {
          const originalError = new Error(errorMessage);
          const context = createMockContext({ workerName });

          const executionError = new ExecutionError(workerName, originalError, context);

          // Message should include the original error message
          expect(executionError.message).toContain(errorMessage);
          // Message should include the worker name
          expect(executionError.message).toContain(workerName);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: ExecutionError context includes execution details
   *
   * For any execution context, the ExecutionError should include all
   * relevant execution details in its context.
   */
  it('should include execution context details', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.uuid(),
        fc.integer({ min: 1, max: 10 }),
        fc.constantFrom('memory', 'queue', 'cron', 'event'),
        (workerName, executionId, attemptNumber, strategy) => {
          const originalError = new Error('test error');
          const context = createMockContext({
            workerName,
            executionId,
            attemptNumber,
            strategy: strategy as 'memory' | 'queue' | 'cron' | 'event',
          });

          const executionError = new ExecutionError(workerName, originalError, context);

          // Context should include all execution details
          expect(executionError.context?.workerName).toBe(workerName);
          expect(executionError.context?.executionId).toBe(executionId);
          expect(executionError.context?.attemptNumber).toBe(attemptNumber);
          expect(executionError.context?.strategy).toBe(strategy);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: getRootCause returns the deepest error in the chain
   *
   * For any chain of errors, getRootCause should return the original error
   * at the bottom of the chain.
   */
  it('should return root cause from error chain', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.integer({ min: 1, max: 5 }),
        (rootMessage, chainDepth) => {
          // Create a chain of errors
          let currentError: Error = new Error(rootMessage);
          for (let i = 0; i < chainDepth; i++) {
            const wrapper = new Error(`wrapper-${i}`);
            wrapper.cause = currentError;
            currentError = wrapper;
          }

          const context = createMockContext();
          const executionError = new ExecutionError('test-worker', currentError, context);

          // getRootCause should return the original error
          const rootCause = executionError.getRootCause();
          expect(rootCause.message).toBe(rootMessage);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: ExecutionError has correct error code
   *
   * For any ExecutionError, the code should be EXECUTION_FAILED.
   */
  it('should have EXECUTION_FAILED error code', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (workerName) => {
          const originalError = new Error('test error');
          const context = createMockContext({ workerName });

          const executionError = new ExecutionError(workerName, originalError, context);

          expect(executionError.code).toBe(ErrorCodes.EXECUTION_FAILED);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: isExecutionError type guard works correctly
   *
   * For any ExecutionError, isExecutionError should return true.
   * For any other error, it should return false.
   */
  it('should correctly identify ExecutionError via type guard', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (workerName) => {
          const originalError = new Error('test error');
          const context = createMockContext({ workerName });

          const executionError = new ExecutionError(workerName, originalError, context);
          const regularError = new Error('regular error');
          const jobRunnerError = new JobRunnerError('test', ErrorCodes.CONFIGURATION_ERROR);

          expect(isExecutionError(executionError)).toBe(true);
          expect(isExecutionError(regularError)).toBe(false);
          expect(isExecutionError(jobRunnerError)).toBe(false);
          expect(isExecutionError(null)).toBe(false);
          expect(isExecutionError(undefined)).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/**
 * Additional error hierarchy tests
 */
describe('Error Hierarchy - Type Guards and Error Codes', () => {
  /**
   * Property: All JobRunnerError subclasses are identified by isJobRunnerError
   */
  it('should identify all JobRunnerError subclasses', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (name) => {
          const errors = [
            new WorkerNotFoundError(name),
            new AdapterNotFoundError(name),
            new ValidationError(name, [{ message: 'test' }]),
            new ConfigurationError('test'),
            new TimeoutError(name, 1000),
            new ShutdownError('test'),
          ];

          for (const error of errors) {
            expect(isJobRunnerError(error)).toBe(true);
          }

          // Regular errors should not be identified
          expect(isJobRunnerError(new Error('test'))).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: RetrySignal is correctly identified
   */
  it('should correctly identify RetrySignal', () => {
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 0, max: 60000 })),
        fc.option(fc.string({ minLength: 1, maxLength: 100 })),
        (delay, reason) => {
          const signal = new RetrySignal(delay ?? undefined, reason ?? undefined);

          expect(isRetrySignal(signal)).toBe(true);
          expect(isRetrySignal(new Error('test'))).toBe(false);
          expect(isJobRunnerError(signal)).toBe(false); // RetrySignal is NOT a JobRunnerError
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: Each error type has the correct error code
   */
  it('should have correct error codes for each error type', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (name) => {
          expect(new WorkerNotFoundError(name).code).toBe(ErrorCodes.WORKER_NOT_FOUND);
          expect(new AdapterNotFoundError(name).code).toBe(ErrorCodes.ADAPTER_NOT_FOUND);
          expect(new ValidationError(name, []).code).toBe(ErrorCodes.VALIDATION_FAILED);
          expect(new ConfigurationError('test').code).toBe(ErrorCodes.CONFIGURATION_ERROR);
          expect(new TimeoutError(name, 1000).code).toBe(ErrorCodes.TIMEOUT);
          expect(new ShutdownError('test').code).toBe(ErrorCodes.SHUTDOWN_ERROR);
          expect(new RetrySignal().code).toBe(ErrorCodes.RETRY_SIGNAL);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: ValidationError includes all validation issues
   */
  it('should include all validation issues in ValidationError', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.array(
          fc.record({
            path: fc.option(fc.string({ minLength: 1, maxLength: 50 })),
            message: fc.string({ minLength: 1, maxLength: 100 }),
            code: fc.option(fc.string({ minLength: 1, maxLength: 20 })),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        (workerName, issues) => {
          const validationIssues: ValidationIssue[] = issues.map((i) => ({
            path: i.path ?? undefined,
            message: i.message,
            code: i.code ?? undefined,
          }));

          const error = new ValidationError(workerName, validationIssues);

          expect(error.issues).toEqual(validationIssues);
          expect(error.issues.length).toBe(validationIssues.length);

          // Message should include all issue messages
          for (const issue of validationIssues) {
            expect(error.message).toContain(issue.message);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: toJSON produces serializable output
   */
  it('should produce serializable JSON output', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (name) => {
          const errors = [
            new WorkerNotFoundError(name),
            new AdapterNotFoundError(name),
            new ConfigurationError('test', { detail: 'value' }),
            new TimeoutError(name, 1000),
          ];

          for (const error of errors) {
            const json = error.toJSON();

            // Should be serializable
            const serialized = JSON.stringify(json);
            const parsed = JSON.parse(serialized);

            expect(parsed.name).toBe(error.name);
            expect(parsed.message).toBe(error.message);
            expect(parsed.code).toBe(error.code);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
