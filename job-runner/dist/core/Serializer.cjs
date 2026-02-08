'use strict';

// src/core/Serializer.ts
var JSONSerializer = class {
  /**
   * Serialize data to a JSON string.
   *
   * @param data - Data to serialize
   * @returns JSON string representation
   */
  serialize(data) {
    return JSON.stringify(data);
  }
  /**
   * Deserialize data from JSON.
   *
   * @param data - JSON string or already-parsed data
   * @returns Deserialized data
   */
  deserialize(data) {
    if (typeof data === "string") {
      return JSON.parse(data);
    }
    return data;
  }
};
var SuperJSONSerializer = class {
  /**
   * Create a new SuperJSONSerializer.
   *
   * @param superjson - The superjson library instance
   */
  constructor(superjson) {
    this.superjson = superjson;
  }
  /**
   * Serialize data using SuperJSON.
   *
   * @param data - Data to serialize
   * @returns SuperJSON serialized object (contains json and meta)
   */
  serialize(data) {
    return this.superjson.serialize(data);
  }
  /**
   * Deserialize data using SuperJSON.
   *
   * @param data - SuperJSON serialized object or JSON string
   * @returns Deserialized data with types preserved
   */
  deserialize(data) {
    if (typeof data === "string") {
      const parsed = JSON.parse(data);
      return this.superjson.deserialize(parsed);
    }
    if (data !== null && typeof data === "object" && "json" in data) {
      return this.superjson.deserialize(data);
    }
    return this.superjson.deserialize({ json: data });
  }
};
var PassthroughSerializer = class {
  /**
   * Return data unchanged.
   */
  serialize(data) {
    return data;
  }
  /**
   * Return data unchanged.
   */
  deserialize(data) {
    return data;
  }
};
function createJSONSerializer() {
  return new JSONSerializer();
}
function createSuperJSONSerializer(superjson) {
  return new SuperJSONSerializer(superjson);
}
function createPassthroughSerializer() {
  return new PassthroughSerializer();
}
var defaultSerializer = new JSONSerializer();

exports.JSONSerializer = JSONSerializer;
exports.PassthroughSerializer = PassthroughSerializer;
exports.SuperJSONSerializer = SuperJSONSerializer;
exports.createJSONSerializer = createJSONSerializer;
exports.createPassthroughSerializer = createPassthroughSerializer;
exports.createSuperJSONSerializer = createSuperJSONSerializer;
exports.defaultSerializer = defaultSerializer;
//# sourceMappingURL=Serializer.cjs.map
//# sourceMappingURL=Serializer.cjs.map