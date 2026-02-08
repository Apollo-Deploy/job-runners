/**
 * Serializer implementations for @apollo-deploy/job-runner
 *
 * Provides serialization/deserialization for data crossing adapter boundaries.
 * - JSONSerializer: Default, handles standard JSON types
 * - SuperJSONSerializer: Optional, handles Date, Map, Set, BigInt
 * - PassthroughSerializer: No transformation (for MemoryAdapter)
 *
 * @example Using Default JSON Serializer
 * ```typescript
 * import { JSONSerializer } from '@apollo-deploy/job-runner';
 *
 * const serializer = new JSONSerializer();
 *
 * const data = { name: 'test', count: 42 };
 * const serialized = serializer.serialize(data);   // '{"name":"test","count":42}'
 * const deserialized = serializer.deserialize(serialized); // { name: 'test', count: 42 }
 * ```
 *
 * @example Using SuperJSON for Complex Types
 * ```typescript
 * import superjson from 'superjson';
 * import { SuperJSONSerializer, JobRunner } from '@apollo-deploy/job-runner';
 *
 * const serializer = new SuperJSONSerializer(superjson);
 *
 * // Preserves Date, Map, Set, BigInt
 * const data = {
 *   date: new Date('2024-01-01'),
 *   map: new Map([['key', 'value']]),
 *   set: new Set([1, 2, 3]),
 * };
 *
 * const serialized = serializer.serialize(data);
 * const deserialized = serializer.deserialize(serialized);
 *
 * console.log(deserialized.date instanceof Date); // true
 * console.log(deserialized.map instanceof Map);   // true
 *
 * // Use with JobRunner
 * const runner = new JobRunner({
 *   serializer: new SuperJSONSerializer(superjson),
 *   workers: [MyWorker],
 * });
 * ```
 *
 * @packageDocumentation
 */

import type { Serializer } from '../types.js';

// ============================================================================
// JSON Serializer (Default)
// ============================================================================

/**
 * Default JSON serializer.
 *
 * Handles standard JSON-compatible types:
 * - string, number, boolean, null
 * - Arrays and plain objects
 *
 * Does NOT preserve:
 * - Date (serialized as ISO string, deserialized as string)
 * - Map, Set (lost in serialization)
 * - BigInt (throws error)
 * - undefined (converted to null in arrays, omitted in objects)
 *
 * @example
 * ```typescript
 * const serializer = new JSONSerializer();
 *
 * const data = { name: 'test', count: 42 };
 * const serialized = serializer.serialize(data);
 * const deserialized = serializer.deserialize(serialized);
 *
 * console.log(deserialized); // { name: 'test', count: 42 }
 * ```
 */
export class JSONSerializer implements Serializer {
  /**
   * Serialize data to a JSON string.
   *
   * @param data - Data to serialize
   * @returns JSON string representation
   */
  serialize<T>(data: T): string {
    return JSON.stringify(data);
  }

  /**
   * Deserialize data from JSON.
   *
   * @param data - JSON string or already-parsed data
   * @returns Deserialized data
   */
  deserialize<T>(data: unknown): T {
    if (typeof data === 'string') {
      return JSON.parse(data) as T;
    }
    // Already parsed (e.g., from Redis which may auto-parse)
    return data as T;
  }
}

// ============================================================================
// SuperJSON Serializer (Optional)
// ============================================================================

/**
 * Type definition for SuperJSON library.
 * This allows the serializer to work without a hard dependency on superjson.
 */
interface SuperJSONLike {
  serialize<T>(data: T): { json: unknown; meta?: unknown };
  deserialize<T>(data: { json: unknown; meta?: unknown }): T;
}

/**
 * SuperJSON serializer for complex types.
 *
 * Preserves JavaScript types that JSON.stringify loses:
 * - Date → Date
 * - Map → Map
 * - Set → Set
 * - BigInt → BigInt
 * - undefined → undefined
 * - NaN, Infinity → NaN, Infinity
 * - RegExp → RegExp
 *
 * Requires the `superjson` package to be installed as a peer dependency.
 *
 * @example
 * ```typescript
 * import superjson from 'superjson';
 *
 * const serializer = new SuperJSONSerializer(superjson);
 *
 * const data = {
 *   date: new Date('2024-01-01'),
 *   map: new Map([['key', 'value']]),
 *   set: new Set([1, 2, 3]),
 * };
 *
 * const serialized = serializer.serialize(data);
 * const deserialized = serializer.deserialize(serialized);
 *
 * console.log(deserialized.date instanceof Date); // true
 * console.log(deserialized.map instanceof Map);   // true
 * console.log(deserialized.set instanceof Set);   // true
 * ```
 */
export class SuperJSONSerializer implements Serializer {
  /**
   * Create a new SuperJSONSerializer.
   *
   * @param superjson - The superjson library instance
   */
  constructor(private readonly superjson: SuperJSONLike) {}

  /**
   * Serialize data using SuperJSON.
   *
   * @param data - Data to serialize
   * @returns SuperJSON serialized object (contains json and meta)
   */
  serialize<T>(data: T): { json: unknown; meta?: unknown } {
    return this.superjson.serialize(data);
  }

  /**
   * Deserialize data using SuperJSON.
   *
   * @param data - SuperJSON serialized object or JSON string
   * @returns Deserialized data with types preserved
   */
  deserialize<T>(data: unknown): T {
    // Handle JSON string input
    if (typeof data === 'string') {
      const parsed = JSON.parse(data) as { json: unknown; meta?: unknown };
      return this.superjson.deserialize<T>(parsed);
    }

    // Handle already-parsed SuperJSON format
    if (
      data !== null &&
      typeof data === 'object' &&
      'json' in data
    ) {
      return this.superjson.deserialize<T>(data as { json: unknown; meta?: unknown });
    }

    // Fallback: treat as plain data (no meta)
    return this.superjson.deserialize<T>({ json: data });
  }
}

// ============================================================================
// Passthrough Serializer
// ============================================================================

/**
 * Passthrough serializer that performs no transformation.
 *
 * Useful for:
 * - MemoryAdapter where data stays in the same process
 * - Testing scenarios
 * - When data is already serialized
 *
 * @example
 * ```typescript
 * const serializer = new PassthroughSerializer();
 *
 * const data = { date: new Date() };
 * const serialized = serializer.serialize(data);
 *
 * console.log(serialized === data); // true (same reference)
 * ```
 */
export class PassthroughSerializer implements Serializer {
  /**
   * Return data unchanged.
   */
  serialize<T>(data: T): T {
    return data;
  }

  /**
   * Return data unchanged.
   */
  deserialize<T>(data: unknown): T {
    return data as T;
  }
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Create the default JSON serializer.
 */
export function createJSONSerializer(): Serializer {
  return new JSONSerializer();
}

/**
 * Create a SuperJSON serializer.
 *
 * @param superjson - The superjson library instance
 */
export function createSuperJSONSerializer(superjson: SuperJSONLike): Serializer {
  return new SuperJSONSerializer(superjson);
}

/**
 * Create a passthrough serializer.
 */
export function createPassthroughSerializer(): Serializer {
  return new PassthroughSerializer();
}

// ============================================================================
// Default Export
// ============================================================================

/**
 * Default serializer instance (JSON).
 */
export const defaultSerializer: Serializer = new JSONSerializer();
