/**
 * Circuit breaker pattern implementation
 *
 * Prevents cascading failures by stopping requests to failing services
 *
 * @packageDocumentation
 */

/**
 * Circuit breaker states
 */
export enum CircuitBreakerState {
  CLOSED = 'closed',      // Normal operation
  OPEN = 'open',          // Failing, reject requests
  HALF_OPEN = 'half-open', // Testing if service recovered
}

/**
 * Circuit breaker configuration
 */
export interface CircuitBreakerConfig {
  /** Failure threshold before opening (default: 5) */
  failureThreshold?: number;

  /** Success threshold to close from half-open (default: 2) */
  successThreshold?: number;

  /** Timeout before attempting recovery in ms (default: 60000) */
  timeout?: number;

  /** Custom error predicate to determine if error should count */
  isFailure?: (error: Error) => boolean;
}

/**
 * Circuit breaker implementation
 */
export class CircuitBreaker {
  private state = CircuitBreakerState.CLOSED;
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime?: number;

  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly timeout: number;
  private readonly isFailure: (error: Error) => boolean;

  constructor(config: CircuitBreakerConfig = {}) {
    this.failureThreshold = config.failureThreshold ?? 5;
    this.successThreshold = config.successThreshold ?? 2;
    this.timeout = config.timeout ?? 60000;
    this.isFailure = config.isFailure ?? (() => true);
  }

  /**
   * Get the current state
   */
  getState(): CircuitBreakerState {
    if (this.state === CircuitBreakerState.OPEN) {
      // Check if timeout has passed
      if (this.lastFailureTime && Date.now() - this.lastFailureTime > this.timeout) {
        this.state = CircuitBreakerState.HALF_OPEN;
        this.successCount = 0;
      }
    }
    return this.state;
  }

  /**
   * Execute a function with circuit breaker protection
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.getState();

    if (state === CircuitBreakerState.OPEN) {
      throw new Error(
        `Circuit breaker is OPEN. Service is unavailable. Retry after ${this.timeout}ms`
      );
    }

    try {
      const result = await fn();

      // Record success
      if (state === CircuitBreakerState.HALF_OPEN) {
        this.successCount++;
        if (this.successCount >= this.successThreshold) {
          this.reset();
        }
      } else if (state === CircuitBreakerState.CLOSED) {
        this.failureCount = 0;
      }

      return result;
    } catch (error) {
      // Record failure
      if (this.isFailure(error as Error)) {
        this.failureCount++;
        this.lastFailureTime = Date.now();

        if (this.failureCount >= this.failureThreshold) {
          this.state = CircuitBreakerState.OPEN;
        }
      }

      throw error;
    }
  }

  /**
   * Reset the circuit breaker to closed state
   */
  reset(): void {
    this.state = CircuitBreakerState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = undefined;
  }

  /**
   * Manually open the circuit breaker
   */
  open(): void {
    this.state = CircuitBreakerState.OPEN;
    this.lastFailureTime = Date.now();
  }

  /**
   * Get statistics
   */
  getStats() {
    return {
      state: this.getState(),
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastFailureTime: this.lastFailureTime,
    };
  }
}

/**
 * Create a circuit breaker
 */
export function createCircuitBreaker(config?: CircuitBreakerConfig): CircuitBreaker {
  return new CircuitBreaker(config);
}
