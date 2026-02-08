import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    types: 'src/types.ts',
    errors: 'src/errors.ts',
    // Base
    'base/BaseWorker': 'src/base/BaseWorker.ts',
    'base/WorkerContext': 'src/base/WorkerContext.ts',
    // Core
    'core/JobSystem': 'src/core/JobSystem.ts',
    'core/WorkerRegistry': 'src/core/WorkerRegistry.ts',
    'core/WorkerFactory': 'src/core/WorkerFactory.ts',
    'core/BaseAdapter': 'src/core/BaseAdapter.ts',
    'core/ExecutionPipeline': 'src/core/ExecutionPipeline.ts',
    'core/MemoryAdapter': 'src/core/MemoryAdapter.ts',
    'core/EventBus': 'src/core/EventBus.ts',
    'core/Serializer': 'src/core/Serializer.ts',
    // Middleware
    'middleware/Pipeline': 'src/middleware/Pipeline.ts',
    'middleware/builtins': 'src/middleware/builtins.ts',
    'middleware/types': 'src/middleware/types.ts',
    // Decorators
    'decorators/Worker': 'src/decorators/Worker.ts',
    'decorators/JobHandler': 'src/decorators/JobHandler.ts',
    // Plugins
    'plugins/types': 'src/plugins/types.ts',
    'plugins/registry': 'src/plugins/registry.ts',
    // Utils
    'utils/BackoffStrategy': 'src/utils/BackoffStrategy.ts',
    'utils/CircuitBreaker': 'src/utils/CircuitBreaker.ts',
    'utils/DependencyGraph': 'src/utils/DependencyGraph.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  splitting: false,
  treeshake: true,
  minify: false,
  target: 'es2020',
  outDir: 'dist',
  external: ['reflect-metadata'],
});
