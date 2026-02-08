/**
 * Dependency graph for analyzing worker dependencies
 *
 * @packageDocumentation
 */

import type { WorkerMetadata } from '../types.js';

/**
 * Dependency graph node
 */
interface DependencyNode {
  metadata: WorkerMetadata;
  dependencies: Set<string>;
  dependents: Set<string>;
}

/**
 * Dependency graph for workers
 */
export class DependencyGraph {
  private nodes = new Map<string, DependencyNode>();

  /**
   * Add a worker to the graph
   */
  addWorker(metadata: WorkerMetadata, dependencies: string[] = []): void {
    if (!this.nodes.has(metadata.name)) {
      this.nodes.set(metadata.name, {
        metadata,
        dependencies: new Set(dependencies),
        dependents: new Set(),
      });
    }

    // Update dependents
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
  getDependencies(workerName: string): string[] {
    const node = this.nodes.get(workerName);
    return node ? Array.from(node.dependencies) : [];
  }

  /**
   * Get dependents of a worker
   */
  getDependents(workerName: string): string[] {
    const node = this.nodes.get(workerName);
    return node ? Array.from(node.dependents) : [];
  }

  /**
   * Check if there are circular dependencies
   */
  hasCircularDependencies(): boolean {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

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
  getCircularDependencies(): string[][] {
    const cycles: string[][] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    const path: string[] = [];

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
  getTopologicalSort(): string[] {
    const visited = new Set<string>();
    const stack: string[] = [];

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
  getExecutionOrder(): string[] {
    if (this.hasCircularDependencies()) {
      throw new Error('Cannot determine execution order: circular dependencies detected');
    }

    return this.getTopologicalSort();
  }

  // Private helper methods

  private hasCycle(
    node: string,
    visited: Set<string>,
    recursionStack: Set<string>
  ): boolean {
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

  private findCycles(
    node: string,
    visited: Set<string>,
    recursionStack: Set<string>,
    path: string[],
    cycles: string[][]
  ): void {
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

  private topologicalSortDFS(
    node: string,
    visited: Set<string>,
    stack: string[]
  ): void {
    visited.add(node);

    const dependencies = this.getDependencies(node);
    for (const dep of dependencies) {
      if (!visited.has(dep)) {
        this.topologicalSortDFS(dep, visited, stack);
      }
    }

    stack.push(node);
  }
}

/**
 * Create a dependency graph
 */
export function createDependencyGraph(): DependencyGraph {
  return new DependencyGraph();
}
