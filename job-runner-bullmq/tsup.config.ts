import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['bullmq', 'ioredis', '@apollo-deploy/job-runner'],
  treeshake: true,
  minify: false,
});
