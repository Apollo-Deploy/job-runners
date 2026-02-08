'use strict';

// src/utils/BackoffStrategy.ts
function calculateBackoffDelay(config, attemptNumber) {
  const { type, delay = 1e3, maxDelay, calculate } = config;
  if (type === "custom" && calculate) {
    return calculate(attemptNumber - 1);
  }
  if (type === "fixed") {
    return delay;
  }
  if (type === "exponential") {
    const exponentialDelay = delay * Math.pow(2, attemptNumber - 1);
    return maxDelay ? Math.min(exponentialDelay, maxDelay) : exponentialDelay;
  }
  return delay;
}
function createBackoffStrategy(config) {
  return (attemptNumber) => {
    return calculateBackoffDelay(config, attemptNumber);
  };
}
var BackoffStrategies = {
  /**
   * Fixed delay: always wait the same amount
   */
  fixed: (delay) => ({
    type: "fixed",
    delay
  }),
  /**
   * Exponential backoff: delay doubles with each attempt
   */
  exponential: (delay, maxDelay) => ({
    type: "exponential",
    delay,
    maxDelay
  }),
  /**
   * Linear backoff: delay increases linearly
   */
  linear: (baseDelay, increment, maxDelay) => ({
    type: "exponential",
    delay: baseDelay,
    maxDelay: maxDelay ?? baseDelay + increment * 10
  }),
  /**
   * Custom backoff: use a custom calculation function
   */
  custom: (calculate) => ({
    type: "custom",
    calculate
  }),
  /**
   * Polynomial backoff: delay grows polynomially
   * Example: attemptsMade^2 * baseDelay, capped at maxDelay
   */
  polynomial: (baseDelay, exponent = 2, maxDelay) => ({
    type: "custom",
    calculate: (attemptsMade) => {
      const delay = Math.pow(attemptsMade + 1, exponent) * baseDelay;
      return maxDelay ? Math.min(delay, maxDelay) : delay;
    }
  }),
  /**
   * Fibonacci backoff: delay follows Fibonacci sequence
   */
  fibonacci: (baseDelay, maxDelay) => {
    const fib = (n) => {
      if (n <= 1) return n;
      let a = 0, b = 1;
      for (let i = 2; i <= n; i++) {
        [a, b] = [b, a + b];
      }
      return b;
    };
    return {
      type: "custom",
      calculate: (attemptsMade) => {
        const delay = fib(attemptsMade + 1) * baseDelay;
        return maxDelay ? Math.min(delay, maxDelay) : delay;
      }
    };
  }
};

exports.BackoffStrategies = BackoffStrategies;
exports.calculateBackoffDelay = calculateBackoffDelay;
exports.createBackoffStrategy = createBackoffStrategy;
//# sourceMappingURL=BackoffStrategy.cjs.map
//# sourceMappingURL=BackoffStrategy.cjs.map