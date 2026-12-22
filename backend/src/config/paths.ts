import { statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

/*
 * Name of the global that backend/jest.config.js defines. Jest loads the
 * sources as ES modules, where neither __dirname nor a CommonJS module location
 * is available, so the Jest configuration passes its own absolute directory.
 */
export const BACKEND_ROOT_GLOBAL = '__MARKETPLACE_BACKEND_ROOT__';

/*
 * Deterministic base directories for relative configuration paths.
 *
 * Both backend/src/config (ts-node) and backend/dist/config (compiled output)
 * sit two levels below the backend workspace, so the result never depends on
 * process.cwd(). Under Jest ESM the injected absolute path is used instead and
 * must point at a real backend directory. When neither source is usable, fail
 * instead of guessing a location.
 */
export function detectBackendRoot(
  moduleDirectory: string | undefined,
  injectedRoot: unknown,
): string {
  if (moduleDirectory !== undefined) {
    return resolve(moduleDirectory, '..', '..');
  }

  if (typeof injectedRoot !== 'string' || !isAbsolute(injectedRoot)) {
    throw new Error(
      `Cannot determine the backend root: __dirname is unavailable and ${BACKEND_ROOT_GLOBAL} is not set to an absolute path`,
    );
  }

  if (!isBackendDirectory(injectedRoot)) {
    throw new Error(
      `Invalid ${BACKEND_ROOT_GLOBAL}: ${injectedRoot} is not a directory containing jest.config.js`,
    );
  }

  return injectedRoot;
}

function isBackendDirectory(directory: string): boolean {
  try {
    return (
      statSync(directory).isDirectory() &&
      statSync(join(directory, 'jest.config.js')).isFile()
    );
  } catch {
    return false;
  }
}

export const BACKEND_ROOT: string = detectBackendRoot(
  typeof __dirname === 'undefined' ? undefined : __dirname,
  (globalThis as Record<string, unknown>)[BACKEND_ROOT_GLOBAL],
);

export const REPOSITORY_ROOT: string = resolve(BACKEND_ROOT, '..');

/**
 * Relative paths keep the original repository-root contract
 * (for example "secrets/db_password"); absolute paths are returned unchanged.
 */
export function resolveRepositoryPath(
  configuredPath: string,
  repositoryRoot: string = REPOSITORY_ROOT,
): string {
  return isAbsolute(configuredPath)
    ? configuredPath
    : resolve(repositoryRoot, configuredPath);
}

/**
 * Environment files in priority order: a backend-local file wins over the
 * repository-root file. Variables already present in process.env always win.
 */
export function buildEnvFilePaths(
  backendRoot: string = BACKEND_ROOT,
  repositoryRoot: string = REPOSITORY_ROOT,
): string[] {
  return [resolve(backendRoot, '.env'), resolve(repositoryRoot, '.env')];
}
