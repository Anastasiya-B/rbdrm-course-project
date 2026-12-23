import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

import { BACKEND_ROOT } from '../../src/config/paths';

/*
 * Runs the real AppModule inside a nested Jest (ESM) process against an
 * isolated temporary repository layout containing only synthetic files, from
 * several working directories. No private environment file is read and no
 * external service is contacted: importing AppModule only evaluates
 * ConfigModule.forRoot(), which loads the environment files.
 */

/*
 * ConfigModule only exports keys known to the environment schema into
 * process.env, so optional schema keys carry the unique sentinel values.
 */
const KEYS = [
  'JWT_KID',
  'BROKER_URL',
  'PAYMENT_WEBHOOK_SECRET',
  'REFRESH_TOKEN_PEPPER',
  'REDIS_URL',
  'REDIS_QUEUE_URL',
];

const PROBE_SPEC = `
import { writeFileSync } from 'node:fs';

it('reports the effective configuration', async () => {
  await import('../src/app.module');
  const paths = await import('../src/config/paths');

  const keys = ${JSON.stringify(KEYS)};

  writeFileSync(
    process.env.S1F_PROBE_OUTPUT as string,
    JSON.stringify({
      env: Object.fromEntries(keys.map(key => [key, process.env[key] ?? null])),
      backendRoot: paths.BACKEND_ROOT,
      repositoryRoot: paths.REPOSITORY_ROOT,
      secretPath: paths.resolveRepositoryPath('secrets/db_password'),
    }),
  );
});
`;

/* System variables needed for portable execution of the nested process. */
const SYSTEM_ENV_NAMES = ['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'SystemRoot'];

interface Probe {
  env: Record<string, string | null>;
  backendRoot: string;
  repositoryRoot: string;
  secretPath: string;
}

describe('default configuration paths in an isolated repository layout', () => {
  let sandbox: string;
  let repositoryRoot: string;
  let backendRoot: string;
  let unrelatedDirectory: string;

  beforeAll(() => {
    sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'config-layout-')));
    repositoryRoot = join(sandbox, 'repo with spaces');
    backendRoot = join(repositoryRoot, 'backend');
    unrelatedDirectory = join(sandbox, 'unrelated cwd');

    mkdirSync(join(backendRoot, 'test'), { recursive: true });
    mkdirSync(unrelatedDirectory);

    cpSync(join(BACKEND_ROOT, 'src'), join(backendRoot, 'src'), {
      recursive: true,
      filter: source => basename(source) !== 'dist',
    });
    cpSync(
      join(BACKEND_ROOT, 'jest.config.js'),
      join(backendRoot, 'jest.config.js'),
    );
    cpSync(
      join(BACKEND_ROOT, 'tsconfig.json'),
      join(backendRoot, 'tsconfig.json'),
    );
    symlinkSync(
      resolve(BACKEND_ROOT, '..', 'node_modules'),
      join(repositoryRoot, 'node_modules'),
    );

    // Jest itself requires a package.json at or above its working directory.
    for (const directory of [repositoryRoot, backendRoot, unrelatedDirectory]) {
      writeFileSync(join(directory, 'package.json'), '{"private":true}\n');
    }

    writeFileSync(join(backendRoot, 'test', 'probe.spec.ts'), PROBE_SPEC);

    writeFileSync(
      join(backendRoot, '.env'),
      'JWT_KID=from-backend\nPAYMENT_WEBHOOK_SECRET=backend-wins\nREFRESH_TOKEN_PEPPER=backend-file\n',
    );
    writeFileSync(
      join(repositoryRoot, '.env'),
      'BROKER_URL=from-root\nPAYMENT_WEBHOOK_SECRET=root-loses\nREFRESH_TOKEN_PEPPER=root-file\n',
    );
    writeFileSync(join(sandbox, '.env'), 'REDIS_URL=parent-must-not-load\n');
    writeFileSync(
      join(unrelatedDirectory, '.env'),
      'REDIS_QUEUE_URL=cwd-must-not-load\n',
    );
  });

  afterAll(() => {
    rmSync(sandbox, { recursive: true, force: true });
  });

  function spawnNestedJest(
    cwd: string,
    configFile: string,
    outputFile: string,
  ): SpawnSyncReturns<string> {
    const jestBinary = join(
      BACKEND_ROOT,
      '..',
      'node_modules',
      'jest',
      'bin',
      'jest.js',
    );

    // A minimal environment: no developer-specific application configuration,
    // credentials or NODE_OPTIONS are inherited from the outer process.
    const nestedEnv: NodeJS.ProcessEnv = {};

    for (const name of SYSTEM_ENV_NAMES) {
      const value = process.env[name];

      if (value !== undefined) {
        nestedEnv[name] = value;
      }
    }

    // The layout always uses the config file copied into the isolated
    // backend/, so the injected root points at the temporary directory.
    const result = spawnSync(
      process.execPath,
      [
        jestBinary,
        '--runInBand',
        '--ci',
        '--config',
        join(backendRoot, configFile),
      ],
      {
        cwd,
        encoding: 'utf8',
        env: {
          ...nestedEnv,
          NODE_OPTIONS: '--experimental-vm-modules',
          // Synthetic values: the environment schema and data-source.ts read
          // these at import time. No connection is ever made.
          PORT: '3000',
          DB_URL: 'postgresql://synthetic@localhost:5432/synthetic',
          DB_HOST: 'localhost',
          DB_PORT: '5432',
          DB_USER: 'synthetic',
          DB_PASSWORD: 'synthetic',
          DB_NAME: 'synthetic',
          S1F_PROBE_OUTPUT: outputFile,
          REFRESH_TOKEN_PEPPER: 'from-process',
        },
      },
    );

    return result;
  }

  function runNestedJest(cwd: string): Probe {
    const outputFile = join(sandbox, `probe-${Date.now()}-${Math.random()}.json`);
    const result = spawnNestedJest(cwd, 'jest.config.js', outputFile);

    expect(`${result.stdout}${result.stderr}`).toContain('1 passed');
    expect(result.status).toBe(0);

    return JSON.parse(readFileSync(outputFile, 'utf8')) as Probe;
  }

  const executionDirectories: Array<[string, () => string]> = [
    ['the backend directory', () => backendRoot],
    ['the repository root', () => repositoryRoot],
    ['an unrelated working directory', () => unrelatedDirectory],
  ];

  it.each(executionDirectories)(
    'resolves roots, env files and secret paths when Jest runs from %s',
    (_name, getCwd) => {
      const probe = runNestedJest(getCwd());

      expect(probe.backendRoot).toBe(backendRoot);
      expect(probe.repositoryRoot).toBe(repositoryRoot);
      expect(probe.secretPath).toBe(
        join(repositoryRoot, 'secrets', 'db_password'),
      );

      expect(probe.env.JWT_KID).toBe('from-backend');
      expect(probe.env.BROKER_URL).toBe('from-root');
      expect(probe.env.PAYMENT_WEBHOOK_SECRET).toBe('backend-wins');
      expect(probe.env.REFRESH_TOKEN_PEPPER).toBe('from-process');
      expect(probe.env.REDIS_URL).toBeNull();
      expect(probe.env.REDIS_QUEUE_URL).toBeNull();
    },
    180000,
  );

  it('fails before loading any env file when the injected root is invalid', () => {
    const invalidRoot = join(sandbox, 'does-not-exist', 'backend');
    const original = readFileSync(join(backendRoot, 'jest.config.js'), 'utf8');
    const patched = original.replace(
      '__MARKETPLACE_BACKEND_ROOT__: __dirname',
      `__MARKETPLACE_BACKEND_ROOT__: ${JSON.stringify(invalidRoot)}`,
    );

    expect(patched).not.toBe(original);
    writeFileSync(join(backendRoot, 'jest.invalid-root.config.js'), patched);

    const outputFile = join(sandbox, 'invalid-root-probe.json');
    const result = spawnNestedJest(
      backendRoot,
      'jest.invalid-root.config.js',
      outputFile,
    );

    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain(
      `Invalid __MARKETPLACE_BACKEND_ROOT__: ${invalidRoot}`,
    );
    expect(existsSync(outputFile)).toBe(false);
  }, 180000);
});
