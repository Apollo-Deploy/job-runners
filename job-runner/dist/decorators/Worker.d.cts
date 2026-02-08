import { WorkerConfig } from '../types.cjs';

/**
 * @Worker decorator for defining job workers
 *
 * Provides a convenient way to define and register workers with rich configuration.
 *
 * @packageDocumentation
 */

/**
 * Decorator for defining a job worker with advanced configuration.
 *
 * @example
 * ```typescript
 * import { Worker } from '@apollo-deploy/job-runner/decorators/Worker';
 * import { z } from 'zod';
 *
 * @Worker({
 *   name: 'process-video',
 *   queue: {
 *     queueName: 'media',
 *     concurrency: 2,
 *     attempts: 5,
 *     backoff: {
 *       type: 'custom',
 *       calculate: (attemptsMade) => Math.min(attemptsMade ** 2 * 1000, 60000)
 *     },
 *     rateLimit: {
 *       max: 100,
 *       duration: 60000,
 *       groupKey: (job) => job.data.userId
 *     },
 *     isolationGroup: 'heavy-compute',
 *   },
 *   timeout: 300000, // 5 minutes
 *   schema: z.object({
 *     videoUrl: z.string().url(),
 *     format: z.enum(['mp4', 'webm', 'avi']),
 *     quality: z.enum(['low', 'medium', 'high']),
 *   }),
 *   errorHandler: async (error, job, context) => {
 *     if (error instanceof NetworkError) {
 *       await notifyOps('Network issue in video processing', error);
 *     }
 *   },
 *   middleware: [authMiddleware, rateLimitMiddleware, metricsMiddleware],
 *   tags: ['video', 'media', 'cpu-intensive'],
 * })
 * class VideoProcessingWorker extends BaseWorker<VideoData, VideoResult> {
 *   async execute(data: VideoData, context: ExecutionContext) {
 *     // Implementation
 *   }
 * }
 * ```
 *
 * Features:
 * - **Custom Backoff**: Define custom retry backoff strategies
 * - **Rate Limiting**: Limit job execution rate with optional grouping
 * - **Validation**: Automatic input validation with Zod/Yup schemas
 * - **Error Handling**: Custom error handlers for worker-specific logic
 * - **Middleware**: Worker-specific middleware pipeline
 * - **Resource Isolation**: Group workers for resource management
 * - **Tags**: Organize and filter workers for monitoring
 * - **Timeout**: Global execution timeout
 */
declare function Worker(_config: WorkerConfig): <T extends {
    new (...args: unknown[]): unknown;
}>(constructor: T) => T;

export { Worker };
