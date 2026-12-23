import { readFileSync } from 'node:fs';

import { REPOSITORY_ROOT, resolveRepositoryPath } from './paths';

/**
 * Reads the database password from a secret file. Error messages contain only
 * the resolved file path, never file contents.
 */
export function readDbPasswordFile(
  configuredPath: string,
  repositoryRoot: string = REPOSITORY_ROOT,
): string {
  const resolvedPath = resolveRepositoryPath(configuredPath, repositoryRoot);

  try {
    return readFileSync(resolvedPath, 'utf8').trim();
  } catch (error) {
    throw new Error(
      `DB_PASSWORD_FILE could not be read: ${resolvedPath}`,
      { cause: error },
    );
  }
}
