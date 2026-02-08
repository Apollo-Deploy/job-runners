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
export function JobHandler() {
  return function (
    _target: unknown,
    _propertyKey: string | symbol,
    descriptor: PropertyDescriptor
  ) {
    // Mark the method as a job handler
    descriptor.value.__isJobHandler = true;
    return descriptor;
  };
}

/**
 * Check if a method is marked as a job handler
 */
export function isJobHandler(fn: unknown): boolean {
  return typeof fn === 'function' && (fn as any).__isJobHandler === true;
}
