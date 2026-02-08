import { BackoffConfig } from '../types.cjs';

/**
 * Backoff strategies for retry logic
 *
 * @packageDocumentation
 */

/**
 * Calculate backoff delay based on strategy
 */
declare function calculateBackoffDelay(config: BackoffConfig, attemptNumber: number): number;
/**
 * Create a backoff strategy function
 */
declare function createBackoffStrategy(config: BackoffConfig): (attemptNumber: number) => number;
/**
 * Predefined backoff strategies
 */
declare const BackoffStrategies: {
    /**
     * Fixed delay: always wait the same amount
     */
    fixed: (delay: number) => BackoffConfig;
    /**
     * Exponential backoff: delay doubles with each attempt
     */
    exponential: (delay: number, maxDelay?: number) => BackoffConfig;
    /**
     * Linear backoff: delay increases linearly
     */
    linear: (baseDelay: number, increment: number, maxDelay?: number) => BackoffConfig;
    /**
     * Custom backoff: use a custom calculation function
     */
    custom: (calculate: (attemptsMade: number) => number) => BackoffConfig;
    /**
     * Polynomial backoff: delay grows polynomially
     * Example: attemptsMade^2 * baseDelay, capped at maxDelay
     */
    polynomial: (baseDelay: number, exponent?: number, maxDelay?: number) => BackoffConfig;
    /**
     * Fibonacci backoff: delay follows Fibonacci sequence
     */
    fibonacci: (baseDelay: number, maxDelay?: number) => BackoffConfig;
};

export { BackoffStrategies, calculateBackoffDelay, createBackoffStrategy };
