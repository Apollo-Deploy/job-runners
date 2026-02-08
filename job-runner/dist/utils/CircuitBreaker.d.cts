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
declare enum CircuitBreakerState {
    CLOSED = "closed",// Normal operation
    OPEN = "open",// Failing, reject requests
    HALF_OPEN = "half-open"
}
/**
 * Circuit breaker configuration
 */
interface CircuitBreakerConfig {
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
declare class CircuitBreaker {
    private state;
    private failureCount;
    private successCount;
    private lastFailureTime?;
    private readonly failureThreshold;
    private readonly successThreshold;
    private readonly timeout;
    private readonly isFailure;
    constructor(config?: CircuitBreakerConfig);
    /**
     * Get the current state
     */
    getState(): CircuitBreakerState;
    /**
     * Execute a function with circuit breaker protection
     */
    execute<T>(fn: () => Promise<T>): Promise<T>;
    /**
     * Reset the circuit breaker to closed state
     */
    reset(): void;
    /**
     * Manually open the circuit breaker
     */
    open(): void;
    /**
     * Get statistics
     */
    getStats(): {
        state: CircuitBreakerState;
        failureCount: number;
        successCount: number;
        lastFailureTime: number | undefined;
    };
}
/**
 * Create a circuit breaker
 */
declare function createCircuitBreaker(config?: CircuitBreakerConfig): CircuitBreaker;

export { CircuitBreaker, type CircuitBreakerConfig, CircuitBreakerState, createCircuitBreaker };
