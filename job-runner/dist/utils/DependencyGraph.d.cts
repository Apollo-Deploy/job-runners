import { WorkerMetadata } from '../types.cjs';

/**
 * Dependency graph for analyzing worker dependencies
 *
 * @packageDocumentation
 */

/**
 * Dependency graph for workers
 */
declare class DependencyGraph {
    private nodes;
    /**
     * Add a worker to the graph
     */
    addWorker(metadata: WorkerMetadata, dependencies?: string[]): void;
    /**
     * Get dependencies of a worker
     */
    getDependencies(workerName: string): string[];
    /**
     * Get dependents of a worker
     */
    getDependents(workerName: string): string[];
    /**
     * Check if there are circular dependencies
     */
    hasCircularDependencies(): boolean;
    /**
     * Get circular dependencies (if any)
     */
    getCircularDependencies(): string[][];
    /**
     * Get topological sort of workers
     */
    getTopologicalSort(): string[];
    /**
     * Get execution order (respecting dependencies)
     */
    getExecutionOrder(): string[];
    private hasCycle;
    private findCycles;
    private topologicalSortDFS;
}
/**
 * Create a dependency graph
 */
declare function createDependencyGraph(): DependencyGraph;

export { DependencyGraph, createDependencyGraph };
