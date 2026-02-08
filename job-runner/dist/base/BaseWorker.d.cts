import { WorkerConfig, ValidationResult, ExecutionContext } from '../types.cjs';

/**
 * BaseWorker - Abstract base class for all job workers
 *
 * Workers define the business logic for job execution. They are strategy-agnostic
 * and can run on any adapter (Memory, BullMQ, Cron, Event) without modification.
 *
 * @example
 * ```typescript
 * class EmailWorker extends BaseWorker<EmailData, EmailResult> {
 *   static config: WorkerConfig = {
 *     name: 'email-send',
 *     queue: { concurrency: 5, attempts: 3 },
 *     memory: { enabled: true },
 *   };
 *
 *   async execute(data: EmailData, context: ExecutionContext): Promise<EmailResult> {
 *     context.log.info({ to: data.to }, 'Sending email');
 *     // ... send email logic
 *     return { messageId: '123', sent: true };
 *   }
 * }
 * ```
 *
 * @packageDocumentation
 */

/**
 * Abstract base class for all job workers.
 *
 * Workers must:
 * 1. Extend this class with appropriate type parameters
 * 2. Implement the `execute` method
 * 3. Define a static `config` property with worker configuration
 *
 * Workers may optionally implement lifecycle hooks:
 * - `onInit`: Called once when worker is first instantiated
 * - `validate`: Validate input data before execution
 * - `beforeExecute`: Called before execute (after validation)
 * - `afterExecute`: Called after successful execution
 * - `onError`: Called on any error during execution
 *
 * @typeParam TData - Type of the input data payload
 * @typeParam TResult - Type of the execution result
 */
declare abstract class BaseWorker<TData = unknown, TResult = unknown> {
    /**
     * Static configuration for this worker.
     * Must be defined on the worker class.
     *
     * @example
     * ```typescript
     * static config: WorkerConfig = {
     *   name: 'my-worker',
     *   singleton: true,
     *   queue: { concurrency: 5 },
     *   memory: { enabled: true },
     * };
     * ```
     */
    static config: WorkerConfig;
    /**
     * Services injected via dependency injection.
     * Set by the WorkerFactory during instantiation.
     */
    protected services?: Record<string, unknown>;
    /**
     * Set services for dependency injection.
     * Called by WorkerFactory after instantiation.
     *
     * @param services - Services to inject
     */
    setServices(services: Record<string, unknown>): void;
    /**
     * Called once when the worker is first instantiated.
     * Use for one-time initialization (e.g., establishing connections).
     *
     * Note: For singleton workers (default), this is called once per worker.
     * For transient workers, this is called on each instantiation.
     *
     * @example
     * ```typescript
     * async onInit(): Promise<void> {
     *   this.client = await createClient();
     * }
     * ```
     */
    onInit?(): Promise<void>;
    /**
     * Validate input data before execution.
     * Runs on every execution attempt.
     *
     * Supports both synchronous and asynchronous validation.
     * Can integrate with schema libraries (Zod, Yup, etc.).
     *
     * @param data - Input data to validate
     * @returns Validation result with valid flag and optional issues
     *
     * @example
     * ```typescript
     * // With Zod
     * async validate(data: EmailData): Promise<ValidationResult> {
     *   const result = EmailSchema.safeParse(data);
     *   if (result.success) return { valid: true };
     *   return {
     *     valid: false,
     *     issues: result.error.issues.map(i => ({
     *       path: i.path.join('.'),
     *       message: i.message,
     *       code: i.code,
     *     })),
     *   };
     * }
     *
     * // Custom validation
     * async validate(data: EmailData): Promise<ValidationResult> {
     *   const issues = [];
     *   if (!data.to) {
     *     issues.push({ path: 'to', message: 'Recipient required', code: 'REQUIRED' });
     *   }
     *   return { valid: issues.length === 0, issues };
     * }
     * ```
     */
    validate?(data: TData): Promise<ValidationResult>;
    /**
     * Called before execute (after validation passes).
     * Use for pre-execution setup or logging.
     *
     * @param data - Input data
     * @param context - Execution context
     *
     * @example
     * ```typescript
     * async beforeExecute(data: EmailData, context: ExecutionContext): Promise<void> {
     *   context.log.info({ to: data.to }, 'Starting email send');
     * }
     * ```
     */
    beforeExecute?(data: TData, context: ExecutionContext): Promise<void>;
    /**
     * Main execution method - must be implemented by all workers.
     *
     * @param data - Input data payload
     * @param context - Execution context with metadata and utilities
     * @returns Execution result
     *
     * @example
     * ```typescript
     * async execute(data: EmailData, context: ExecutionContext): Promise<EmailResult> {
     *   context.log.info({ to: data.to }, 'Sending email');
     *   const result = await this.emailService.send(data);
     *   return { messageId: result.id, sent: true };
     * }
     * ```
     */
    abstract execute(data: TData, context: ExecutionContext): Promise<TResult>;
    /**
     * Called after successful execution.
     * Use for post-execution cleanup or logging.
     *
     * @param result - Execution result
     * @param context - Execution context
     *
     * @example
     * ```typescript
     * async afterExecute(result: EmailResult, context: ExecutionContext): Promise<void> {
     *   context.log.info({ messageId: result.messageId }, 'Email sent successfully');
     * }
     * ```
     */
    afterExecute?(result: TResult, context: ExecutionContext): Promise<void>;
    /**
     * Called on any error during execution.
     * Called after the failing step, before error is propagated.
     *
     * Use for error logging, cleanup, or custom error handling.
     * Note: Throwing from onError will replace the original error.
     *
     * @param error - The error that occurred
     * @param context - Execution context
     *
     * @example
     * ```typescript
     * async onError(error: Error, context: ExecutionContext): Promise<void> {
     *   context.log.error({ error, attempt: context.attemptNumber }, 'Execution failed');
     *   await this.metrics.increment('email.failed');
     * }
     * ```
     */
    onError?(error: Error, context: ExecutionContext): Promise<void>;
}
/**
 * Type helper to extract the data type from a worker class.
 */
type WorkerDataType<T extends BaseWorker<unknown, unknown>> = T extends BaseWorker<infer TData, unknown> ? TData : never;
/**
 * Type helper to extract the result type from a worker class.
 */
type WorkerResultType<T extends BaseWorker<unknown, unknown>> = T extends BaseWorker<unknown, infer TResult> ? TResult : never;
/**
 * Type for a worker class constructor.
 */
type WorkerClass<TData = unknown, TResult = unknown> = {
    new (...args: unknown[]): BaseWorker<TData, TResult>;
    config: WorkerConfig;
};
/**
 * Check if a class is a valid worker class.
 * A valid worker class must:
 * 1. Have a static `config` property
 * 2. Have a `config.name` property
 *
 * @param cls - Class to check
 * @returns True if the class is a valid worker class
 */
declare function isWorkerClass(cls: unknown): cls is WorkerClass;

export { BaseWorker, type WorkerClass, type WorkerDataType, type WorkerResultType, isWorkerClass };
