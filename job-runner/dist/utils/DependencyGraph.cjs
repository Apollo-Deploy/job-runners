'use strict';

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, key + "" , value);

// src/utils/DependencyGraph.ts
var DependencyGraph = class {
  constructor() {
    __publicField(this, "nodes", /* @__PURE__ */ new Map());
  }
  /**
   * Add a worker to the graph
   */
  addWorker(metadata, dependencies = []) {
    if (!this.nodes.has(metadata.name)) {
      this.nodes.set(metadata.name, {
        metadata,
        dependencies: new Set(dependencies),
        dependents: /* @__PURE__ */ new Set()
      });
    }
    for (const dep of dependencies) {
      const depNode = this.nodes.get(dep);
      if (depNode) {
        depNode.dependents.add(metadata.name);
      }
    }
  }
  /**
   * Get dependencies of a worker
   */
  getDependencies(workerName) {
    const node = this.nodes.get(workerName);
    return node ? Array.from(node.dependencies) : [];
  }
  /**
   * Get dependents of a worker
   */
  getDependents(workerName) {
    const node = this.nodes.get(workerName);
    return node ? Array.from(node.dependents) : [];
  }
  /**
   * Check if there are circular dependencies
   */
  hasCircularDependencies() {
    const visited = /* @__PURE__ */ new Set();
    const recursionStack = /* @__PURE__ */ new Set();
    for (const workerName of this.nodes.keys()) {
      if (!visited.has(workerName)) {
        if (this.hasCycle(workerName, visited, recursionStack)) {
          return true;
        }
      }
    }
    return false;
  }
  /**
   * Get circular dependencies (if any)
   */
  getCircularDependencies() {
    const cycles = [];
    const visited = /* @__PURE__ */ new Set();
    const recursionStack = /* @__PURE__ */ new Set();
    const path = [];
    for (const workerName of this.nodes.keys()) {
      if (!visited.has(workerName)) {
        this.findCycles(workerName, visited, recursionStack, path, cycles);
      }
    }
    return cycles;
  }
  /**
   * Get topological sort of workers
   */
  getTopologicalSort() {
    const visited = /* @__PURE__ */ new Set();
    const stack = [];
    for (const workerName of this.nodes.keys()) {
      if (!visited.has(workerName)) {
        this.topologicalSortDFS(workerName, visited, stack);
      }
    }
    return stack.reverse();
  }
  /**
   * Get execution order (respecting dependencies)
   */
  getExecutionOrder() {
    if (this.hasCircularDependencies()) {
      throw new Error("Cannot determine execution order: circular dependencies detected");
    }
    return this.getTopologicalSort();
  }
  // Private helper methods
  hasCycle(node, visited, recursionStack) {
    visited.add(node);
    recursionStack.add(node);
    const dependencies = this.getDependencies(node);
    for (const dep of dependencies) {
      if (!visited.has(dep)) {
        if (this.hasCycle(dep, visited, recursionStack)) {
          return true;
        }
      } else if (recursionStack.has(dep)) {
        return true;
      }
    }
    recursionStack.delete(node);
    return false;
  }
  findCycles(node, visited, recursionStack, path, cycles) {
    visited.add(node);
    recursionStack.add(node);
    path.push(node);
    const dependencies = this.getDependencies(node);
    for (const dep of dependencies) {
      if (!visited.has(dep)) {
        this.findCycles(dep, visited, recursionStack, path, cycles);
      } else if (recursionStack.has(dep)) {
        const cycleStart = path.indexOf(dep);
        if (cycleStart !== -1) {
          cycles.push([...path.slice(cycleStart), dep]);
        }
      }
    }
    recursionStack.delete(node);
    path.pop();
  }
  topologicalSortDFS(node, visited, stack) {
    visited.add(node);
    const dependencies = this.getDependencies(node);
    for (const dep of dependencies) {
      if (!visited.has(dep)) {
        this.topologicalSortDFS(dep, visited, stack);
      }
    }
    stack.push(node);
  }
};
function createDependencyGraph() {
  return new DependencyGraph();
}

exports.DependencyGraph = DependencyGraph;
exports.createDependencyGraph = createDependencyGraph;
//# sourceMappingURL=DependencyGraph.cjs.map
//# sourceMappingURL=DependencyGraph.cjs.map