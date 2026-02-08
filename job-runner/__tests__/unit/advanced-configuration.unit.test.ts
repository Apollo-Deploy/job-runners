/**
 * Advanced Configuration Tests
 *
 * Tests for the advanced @Worker decorator features including:
 * - Custom backoff strategies
 * - Rate limiting
 * - Input validation
 * - Error handling
 * - Middleware
 * - Resource isolation
 * - Tags
 *
 * @packageDocumentation
 */

import { describe, it, expect, beforeEach } from 'bun:test';
import { z } from 'zod';
import {
  BackoffStrategies,
  RateLimiter,
  RateLimitExceededError,
  validateSchema,
  createValidationSchema,
} from '@apollo-deploy/job-runner';

// ============================================================================
// Backoff Strategy Tests
// ============================================================================

describe('BackoffStrategies', () => {
  describe('fixed', () => {
    it('should return fixed delay', () => {
      const config = BackoffStrategies.fixed(1000);
      expect(config.type).toBe('fixed');
      expect(config.delay).toBe(1000);
    });
  });

  describe('exponential', () => {
    it('should return exponential backoff config', () => {
      const config = BackoffStrategies.exponential(1000, 60000);
      expect(config.type).toBe('exponential');
      expect(config.delay).toBe(1000);
      expect(config.maxDelay).toBe(60000);
    });
  });

  describe('polynomial', () => {
    it('should calculate polynomial backoff', () => {
      const config = BackoffStrategies.polynomial(1000, 2, 60000);
      expect(config.type).toBe('custom');
      expect(config.calculate).toBeDefined();

      // Test calculations
      if (config.calculate) {
        expect(config.calculate(0)).toBe(1000); // (0+1)^2 * 1000 = 1000
        expect(config.calculate(1)).toBe(4000); // (1+1)^2 * 1000 = 4000
        expect(config.calculate(2)).toBe(9000); // (2+1)^2 * 1000 = 9000
        expect(config.calculate(3)).toBe(16000); // (3+1)^2 * 1000 = 16000
        expect(config.calculate(10)).toBe(60000); // Capped at 60000
      }
    });
  });

  describe('fibonacci', () => {
    it('should calculate fibonacci backoff', () => {
      const config = BackoffStrategies.fibonacci(1000, 60000);
      expect(config.type).toBe('custom');
      expect(config.calculate).toBeDefined();

      // Test calculations
      if (config.calculate) {
        expect(config.calculate(0)).toBe(1000); // fib(1) * 1000 = 1
        expect(config.calculate(1)).toBe(1000); // fib(2) * 1000 = 1
        expect(config.calculate(2)).toBe(2000); // fib(3) * 1000 = 2
        expect(config.calculate(3)).toBe(3000); // fib(4) * 1000 = 3
        expect(config.calculate(4)).toBe(5000); // fib(5) * 1000 = 5
      }
    });
  });

  describe('custom', () => {
    it('should accept custom calculation function', () => {
      const customFn = (attemptsMade: number) => attemptsMade * 1000;
      const config = BackoffStrategies.custom(customFn);

      expect(config.type).toBe('custom');
      expect(config.calculate).toBe(customFn);
      expect(config.calculate?.(0)).toBe(0);
      expect(config.calculate?.(1)).toBe(1000);
      expect(config.calculate?.(5)).toBe(5000);
    });
  });
});

// ============================================================================
// Rate Limiter Tests
// ============================================================================

describe('RateLimiter', () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    limiter = new RateLimiter({ max: 5, duration: 1000 });
  });

  it('should allow requests within limit', () => {
    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.isAllowed('user1')).toBe(true);
  });

  it('should reject requests exceeding limit', () => {
    for (let i = 0; i < 5; i++) {
      expect(limiter.isAllowed('user1')).toBe(true);
    }
    expect(limiter.isAllowed('user1')).toBe(false);
  });

  it('should track remaining quota', () => {
    expect(limiter.getRemaining('user1')).toBe(5);
    limiter.isAllowed('user1');
    expect(limiter.getRemaining('user1')).toBe(4);
    limiter.isAllowed('user1');
    expect(limiter.getRemaining('user1')).toBe(3);
  });

  it('should isolate limits per key', () => {
    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.isAllowed('user2')).toBe(true);
    expect(limiter.getRemaining('user1')).toBe(4);
    expect(limiter.getRemaining('user2')).toBe(4);
  });

  it('should reset after duration expires', async () => {
    for (let i = 0; i < 5; i++) {
      expect(limiter.isAllowed('user1')).toBe(true);
    }
    expect(limiter.isAllowed('user1')).toBe(false);

    // Wait for duration to expire
    await new Promise((resolve) => setTimeout(resolve, 1100));

    expect(limiter.isAllowed('user1')).toBe(true);
    expect(limiter.getRemaining('user1')).toBe(4);
  });

  it('should provide reset time', () => {
    limiter.isAllowed('user1');
    const resetTime = limiter.getResetTime('user1');
    expect(resetTime).toBeGreaterThan(0);
    expect(resetTime).toBeLessThanOrEqual(1000);
  });

  it('should clear all buckets', () => {
    limiter.isAllowed('user1');
    limiter.isAllowed('user2');
    limiter.clear();

    expect(limiter.getRemaining('user1')).toBe(5);
    expect(limiter.getRemaining('user2')).toBe(5);
  });

  it('should provide statistics', () => {
    limiter.isAllowed('user1');
    limiter.isAllowed('user2');

    const stats = limiter.getStats();
    expect(stats.totalBuckets).toBe(2);
    expect(stats.activeBuckets).toBe(2);
  });
});

// ============================================================================
// Schema Validation Tests
// ============================================================================

describe('Schema Validation', () => {
  describe('Zod schema validation', () => {
    it('should validate with Zod schema', () => {
      const schema = z.object({
        email: z.string().email(),
        age: z.number().min(0).max(150),
      });

      const result = validateSchema(schema, {
        email: 'user@example.com',
        age: 25,
      });

      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });

    it('should reject invalid data', () => {
      const schema = z.object({
        email: z.string().email(),
        age: z.number().min(0).max(150),
      });

      const result = validateSchema(schema, {
        email: 'invalid-email',
        age: 200,
      });

      expect(result.valid).toBe(false);
      expect(result.issues).toBeDefined();
      expect(result.issues?.length).toBeGreaterThan(0);
    });

    it('should extract validation issues', () => {
      const schema = z.object({
        email: z.string().email('Invalid email'),
        name: z.string().min(1, 'Name required'),
      });

      const result = validateSchema(schema, {
        email: 'not-an-email',
        name: '',
      });

      expect(result.valid).toBe(false);
      expect(result.issues?.length).toBe(2);
      expect(result.issues?.[0].message).toContain('Invalid email');
      expect(result.issues?.[1].message).toContain('Name required');
    });
  });

  describe('Custom validation schema', () => {
    it('should create custom validation schema', () => {
      const customSchema = createValidationSchema((data: unknown) => {
        if (typeof data !== 'object' || data === null) {
          return {
            valid: false,
            issues: [{ message: 'Data must be an object' }],
          };
        }

        const obj = data as Record<string, unknown>;
        if (typeof obj.id !== 'string') {
          return {
            valid: false,
            issues: [{ path: 'id', message: 'ID must be a string' }],
          };
        }

        return { valid: true };
      });

      // Valid data
      const validResult = customSchema.parse({ id: '123' });
      expect(validResult).toEqual({ id: '123' });

      // Invalid data
      expect(() => customSchema.parse({ id: 123 })).toThrow();
    });

    it('should support safeParse', () => {
      const customSchema = createValidationSchema((data: unknown) => {
        if (typeof data !== 'object' || data === null) {
          return {
            valid: false,
            issues: [{ message: 'Data must be an object' }],
          };
        }
        return { valid: true };
      });

      const result = customSchema.safeParse?.({ id: '123' });
      expect(result?.success).toBe(true);
      expect(result?.data).toEqual({ id: '123' });

      const invalidResult = customSchema.safeParse?.(null);
      expect(invalidResult?.success).toBe(false);
    });
  });
});

// ============================================================================
// Integration Tests
// ============================================================================

describe('Advanced Configuration Integration', () => {
  it('should combine backoff strategy with rate limiting', () => {
    const backoff = BackoffStrategies.polynomial(1000, 2, 60000);
    const rateLimit = new RateLimiter({ max: 100, duration: 60000 });

    // Verify backoff calculation
    expect(backoff.calculate?.(0)).toBe(1000);

    // Verify rate limiting
    expect(rateLimit.isAllowed('user1')).toBe(true);
    expect(rateLimit.getRemaining('user1')).toBe(99);
  });

  it('should combine validation with error handling', () => {
    const schema = z.object({
      videoUrl: z.string().url(),
      format: z.enum(['mp4', 'webm']),
    });

    const validData = {
      videoUrl: 'https://example.com/video.mp4',
      format: 'mp4' as const,
    };

    const result = validateSchema(schema, validData);
    expect(result.valid).toBe(true);

    // Simulate error handling
    const invalidData = {
      videoUrl: 'not-a-url',
      format: 'invalid',
    };

    const errorResult = validateSchema(schema, invalidData);
    expect(errorResult.valid).toBe(false);
    expect(errorResult.issues?.length).toBeGreaterThan(0);
  });
});
