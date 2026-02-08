/**
 * Rate limiting utilities for job execution
 *
 * @packageDocumentation
 */

import type { RateLimitConfig } from '../types.js';

/**
 * In-memory rate limiter with TTL support
 */
export class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(private config: RateLimitConfig) {}

  /**
   * Check if a request is allowed under the rate limit
   */
  isAllowed(key: string = 'default'): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    // Create new bucket if doesn't exist or has expired
    if (!bucket || now >= bucket.resetAt) {
      this.buckets.set(key, {
        count: 1,
        resetAt: now + this.config.duration,
      });
      return true;
    }

    // Check if under limit
    if (bucket.count < this.config.max) {
      bucket.count++;
      return true;
    }

    return false;
  }

  /**
   * Get remaining quota for a key
   */
  getRemaining(key: string = 'default'): number {
    const bucket = this.buckets.get(key);
    if (!bucket || Date.now() >= bucket.resetAt) {
      return this.config.max;
    }
    return Math.max(0, this.config.max - bucket.count);
  }

  /**
   * Get time until reset for a key
   */
  getResetTime(key: string = 'default'): number {
    const bucket = this.buckets.get(key);
    if (!bucket) {
      return 0;
    }
    const remaining = bucket.resetAt - Date.now();
    return Math.max(0, remaining);
  }

  /**
   * Reset a specific key
   */
  reset(key: string = 'default'): void {
    this.buckets.delete(key);
  }

  /**
   * Clear all buckets
   */
  clear(): void {
    this.buckets.clear();
  }

  /**
   * Get bucket statistics
   */
  getStats(): { totalBuckets: number; activeBuckets: number } {
    const now = Date.now();
    let activeBuckets = 0;

    for (const bucket of this.buckets.values()) {
      if (now < bucket.resetAt) {
        activeBuckets++;
      }
    }

    return {
      totalBuckets: this.buckets.size,
      activeBuckets,
    };
  }
}

/**
 * Create a rate limiter from config
 */
export function createRateLimiter(config: RateLimitConfig): RateLimiter {
  return new RateLimiter(config);
}

/**
 * Rate limit error
 */
export class RateLimitExceededError extends Error {
  constructor(
    public readonly key: string,
    public readonly limit: number,
    public readonly resetTime: number
  ) {
    super(`Rate limit exceeded for key "${key}" (limit: ${limit})`);
    this.name = 'RateLimitExceededError';
  }
}
