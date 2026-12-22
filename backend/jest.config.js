module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  globals: {
    // Absolute backend directory for src/config/paths.ts under ESM, where
    // __dirname is unavailable. Derived from this file, never from cwd.
    __MARKETPLACE_BACKEND_ROOT__: __dirname,
    'ts-jest': {
      useESM: true,
      tsconfig: {
        module: 'ES2022',
      },
    },
  },
  reporters: ['default'],
  maxWorkers: 1,
  testTimeout: 60000,
};
