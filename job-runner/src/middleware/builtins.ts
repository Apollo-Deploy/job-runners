/**
 * Built-in middleware for @apollo-deploy/job-runner
 *
 * Default middleware execution order:
 * 1. TracingMiddleware - Propagate/generate trace context
 * 2. LoggingMiddleware - Log execution start/end
 * 3. TimeoutMiddleware - Enforce execution timeout
 * 4. ValidationMiddleware - Run worker.validate()
 * 5. ExecutionMiddleware - Execute worker with lifecycle hooks
 *
 * @packageDocumentation
 */

export {
  createTracingMiddleware,
  tracingMiddleware,
  type TracingMiddlewareOptions,
} from './tracing.js';

export {
  createLoggingMiddleware,
  loggingMiddleware,
  type LoggingMiddlewareOptions,
} from './logging.js';

export {
  createTimeoutMiddleware,
  timeoutMiddleware,
  type TimeoutMiddlewareOptions,
} from './timeout.js';

export {
  createValidationMiddleware,
  validationMiddleware,
} from './validation.js';

export {
  createExecutionMiddleware,
  executionMiddleware,
  type ExecutionMiddlewareOptions,
} from './execution.js';

export { getDefaultMiddleware, type DefaultMiddlewareOptions } from './defaults.js';
