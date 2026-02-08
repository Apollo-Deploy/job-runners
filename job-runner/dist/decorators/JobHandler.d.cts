/**
 * @JobHandler decorator for marking methods as job handlers
 *
 * @packageDocumentation
 */
/**
 * Decorator for marking a method as a job handler
 *
 * Useful for marking specific methods in a class that should be
 * treated as job handlers for documentation and tooling purposes.
 *
 * @example
 * ```typescript
 * class UserService {
 *   @JobHandler()
 *   async sendWelcomeEmail(userId: string) {
 *     // ...
 *   }
 *
 *   @JobHandler()
 *   async generateReport(reportId: string) {
 *     // ...
 *   }
 * }
 * ```
 */
declare function JobHandler(): (_target: unknown, _propertyKey: string | symbol, descriptor: PropertyDescriptor) => PropertyDescriptor;
/**
 * Check if a method is marked as a job handler
 */
declare function isJobHandler(fn: unknown): boolean;

export { JobHandler, isJobHandler };
