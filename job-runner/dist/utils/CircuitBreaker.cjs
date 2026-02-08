'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/utils/CircuitBreaker.ts
var CircuitBreakerState = /* @__PURE__ */ ((CircuitBreakerState2) => {
  CircuitBreakerState2["CLOSED"] = "closed";
  CircuitBreakerState2["OPEN"] = "open";
  CircuitBreakerState2["HALF_OPEN"] = "half-open";
  return CircuitBreakerState2;
})(CircuitBreakerState || {});
var CircuitBreaker = class {
  constructor(config = {}) {
    __publicField(this, "state", "closed" /* CLOSED */);
    __publicField(this, "failureCount", 0);
    __publicField(this, "successCount", 0);
    __publicField(this, "lastFailureTime");
    __publicField(this, "failureThreshold");
    __publicField(this, "successThreshold");
    __publicField(this, "timeout");
    __publicField(this, "isFailure");
    this.failureThreshold = config.failureThreshold ?? 5;
    this.successThreshold = config.successThreshold ?? 2;
    this.timeout = config.timeout ?? 6e4;
    this.isFailure = config.isFailure ?? (() => true);
  }
  /**
   * Get the current state
   */
  getState() {
    if (this.state === "open" /* OPEN */) {
      if (this.lastFailureTime && Date.now() - this.lastFailureTime > this.timeout) {
        this.state = "half-open" /* HALF_OPEN */;
        this.successCount = 0;
      }
    }
    return this.state;
  }
  /**
   * Execute a function with circuit breaker protection
   */
  async execute(fn) {
    const state = this.getState();
    if (state === "open" /* OPEN */) {
      throw new Error(
        `Circuit breaker is OPEN. Service is unavailable. Retry after ${this.timeout}ms`
      );
    }
    try {
      const result = await fn();
      if (state === "half-open" /* HALF_OPEN */) {
        this.successCount++;
        if (this.successCount >= this.successThreshold) {
          this.reset();
        }
      } else if (state === "closed" /* CLOSED */) {
        this.failureCount = 0;
      }
      return result;
    } catch (error) {
      if (this.isFailure(error)) {
        this.failureCount++;
        this.lastFailureTime = Date.now();
        if (this.failureCount >= this.failureThreshold) {
          this.state = "open" /* OPEN */;
        }
      }
      throw error;
    }
  }
  /**
   * Reset the circuit breaker to closed state
   */
  reset() {
    this.state = "closed" /* CLOSED */;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = void 0;
  }
  /**
   * Manually open the circuit breaker
   */
  open() {
    this.state = "open" /* OPEN */;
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
      lastFailureTime: this.lastFailureTime
    };
  }
};
function createCircuitBreaker(config) {
  return new CircuitBreaker(config);
}

exports.CircuitBreaker = CircuitBreaker;
exports.CircuitBreakerState = CircuitBreakerState;
exports.createCircuitBreaker = createCircuitBreaker;
//# sourceMappingURL=CircuitBreaker.cjs.map
//# sourceMappingURL=CircuitBreaker.cjs.map