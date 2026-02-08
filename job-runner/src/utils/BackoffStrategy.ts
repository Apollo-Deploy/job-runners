/**
 * Backoff strategies for retry logic
 *
 * @packageDocumentation
 */

import type { BackoffConfig } from '../types.js';

/**
 * Calculate backoff delay based on strategy
 */
export function calculateBackoffDelay(
  config: BackoffConfig,
  attemptNumber: number
): number {
  const { type, delay = 1000, maxDelay, calculate } = config;

  if (type === 'custom' && calculate) {
    return calculate(attemptNumber - 1); // Convert to 0-based
  }

  if (type === 'fixed') {
    return delay;
  }

  if (type === 'exponential') {
    const exponentialDelay = delay * Math.pow(2, attemptNumber - 1);
    return maxDelay ? Math.min(exponentialDelay, maxDelay) : exponentialDelay;
  }

  return delay;
}

/**
 * Create a backoff strategy function
 */
export function createBackoffStrategy(config: BackoffConfig) {
  return (attemptNumber: number): number => {
    return calculateBackoffDelay(config, attemptNumber);
  };
}

/**
 * Predefined backoff strategies
 */
export const BackoffStrategies = {
  /**
   * Fixed delay: always wait the same amount
   */
  fixed: (delay: number): BackoffConfig => ({
    type: 'fixed',
    delay,
  }),

  /**
   * Exponential backoff: delay doubles with each attempt
   */
  exponential: (delay: number, maxDelay?: number): BackoffConfig => ({
    type: 'exponential',
    delay,
    maxDelay,
  }),

  /**
   * Linear backoff: delay increases linearly
   */
  linear: (baseDelay: number, increment: number, maxDelay?: number): BackoffConfig => ({
    type: 'exponential',
    delay: baseDelay,
    maxDelay: maxDelay ?? baseDelay + increment * 10,
  }),

  /**
   * Custom backoff: use a custom calculation function
   */
  custom: (calculate: (attemptsMade: number) => number): BackoffConfig => ({
    type: 'custom',
    calculate,
  }),

  /**
   * Polynomial backoff: delay grows polynomially
   * Example: attemptsMade^2 * baseDelay, capped at maxDelay
   */
  polynomial: (
    baseDelay: number,
    exponent: number = 2,
    maxDelay?: number
  ): BackoffConfig => ({
    type: 'custom',
    calculate: (attemptsMade: number) => {
      const delay = Math.pow(attemptsMade + 1, exponent) * baseDelay;
      return maxDelay ? Math.min(delay, maxDelay) : delay;
    },
  }),

  /**
   * Fibonacci backoff: delay follows Fibonacci sequence
   */
  fibonacci: (baseDelay: number, maxDelay?: number): BackoffConfig => {
    const fib = (n: number): number => {
      if (n <= 1) return n;
      let a = 0,
        b = 1;
      for (let i = 2; i <= n; i++) {
        [a, b] = [b, a + b];
      }
      return b;
    };

    return {
      type: 'custom',
      calculate: (attemptsMade: number) => {
        const delay = fib(attemptsMade + 1) * baseDelay;
        return maxDelay ? Math.min(delay, maxDelay) : delay;
      },
    };
  },
};
