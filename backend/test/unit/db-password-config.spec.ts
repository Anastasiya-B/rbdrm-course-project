import { ConfigModule } from '@nestjs/config';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { readDbPasswordFile } from '../../src/config/db-password-file';
import { validateEnv } from '../../src/config/env.schema';
import {
  BACKEND_ROOT,
  BACKEND_ROOT_GLOBAL,
  REPOSITORY_ROOT,
  buildEnvFilePaths,
  detectBackendRoot,
  resolveRepositoryPath,
} from '../../src/config/paths';
import { DatabaseService } from '../../src/database.service';

const SYNTHETIC_PASSWORD = 'synthetic-test-password';

describe('DB_PASSWORD_FILE resolution', () => {
  const originalCwd = process.cwd();
  let sandbox: string;
  let repositoryRoot: string;
  let backendRoot: string;

  beforeEach(() => {
    sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'db-password-')));
    repositoryRoot = join(sandbox, 'repo with spaces');
    backendRoot = join(repositoryRoot, 'backend');

    mkdirSync(join(repositoryRoot, 'secrets'), { recursive: true });
    mkdirSync(backendRoot, { recursive: true });
    writeFileSync(
      join(repositoryRoot, 'secrets', 'db_password'),
      `${SYNTHETIC_PASSWORD}\n`,
    );
  });

  afterEach(() => {
    process.chdir(originalCwd);
    rmSync(sandbox, { recursive: true, force: true });
  });

  it('resolves the original relative value from the repository root cwd', () => {
    process.chdir(repositoryRoot);

    expect(resolveRepositoryPath('secrets/db_password', repositoryRoot)).toBe(
      join(repositoryRoot, 'secrets', 'db_password'),
    );
    expect(readDbPasswordFile('secrets/db_password', repositoryRoot)).toBe(
      SYNTHETIC_PASSWORD,
    );
  });

  it('resolves the original relative value from the backend cwd', () => {
    process.chdir(backendRoot);

    expect(resolveRepositoryPath('secrets/db_password', repositoryRoot)).toBe(
      join(repositoryRoot, 'secrets', 'db_password'),
    );
    expect(readDbPasswordFile('secrets/db_password', repositoryRoot)).toBe(
      SYNTHETIC_PASSWORD,
    );
  });

  it('resolves the default base identically from any working directory', () => {
    // The default repository root is derived from the module location, so
    // the result must not change with cwd. ts-node (CommonJS) is used because
    // Jest loads sources as ES modules, where the module location is unknown.
    const requireFromBackend = createRequire(join(BACKEND_ROOT, 'package.json'));
    const tsNodeRegister = requireFromBackend.resolve('ts-node/register');
    const pathsModule = join(BACKEND_ROOT, 'src', 'config', 'paths.ts');

    const script = `
      const paths = require(${JSON.stringify(pathsModule)});
      process.stdout.write(paths.resolveRepositoryPath('secrets/db_password'));
    `;

    const expected = resolve(BACKEND_ROOT, '..', 'secrets', 'db_password');
    const workingDirectories = [resolve(BACKEND_ROOT, '..'), BACKEND_ROOT, sandbox];

    for (const cwd of workingDirectories) {
      const result = spawnSync(
        process.execPath,
        ['-r', tsNodeRegister, '-e', script],
        {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            TS_NODE_PROJECT: join(BACKEND_ROOT, 'tsconfig.json'),
            TS_NODE_TRANSPILE_ONLY: 'true',
          },
        },
      );

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(expected);
    }
  });

  it('derives the default roots from the Jest configuration, not from cwd', () => {
    const injected = (globalThis as Record<string, unknown>)[
      BACKEND_ROOT_GLOBAL
    ];

    expect(injected).toBe(BACKEND_ROOT);
    expect(BACKEND_ROOT).toBe(resolve(BACKEND_ROOT));
    expect(REPOSITORY_ROOT).toBe(resolve(BACKEND_ROOT, '..'));
    expect(existsSync(join(BACKEND_ROOT, 'jest.config.js'))).toBe(true);
  });

  it('uses the repository-relative schema default when the variable is missing', () => {
    const env = validateEnv({ DB_URL: 'postgresql://user@localhost/db' });

    expect(env.DB_PASSWORD_FILE).toBe('secrets/db_password');
    expect(readDbPasswordFile(env.DB_PASSWORD_FILE, repositoryRoot)).toBe(
      SYNTHETIC_PASSWORD,
    );
  });

  it('keeps absolute secret paths unchanged', () => {
    const absolute = join(sandbox, 'mounted secrets', 'db_password');

    expect(resolveRepositoryPath(absolute, repositoryRoot)).toBe(absolute);
    expect(resolveRepositoryPath('/run/secrets/db_password', repositoryRoot)).toBe(
      '/run/secrets/db_password',
    );

    mkdirSync(join(sandbox, 'mounted secrets'));
    writeFileSync(absolute, 'absolute-secret\n');

    expect(readDbPasswordFile(absolute, repositoryRoot)).toBe('absolute-secret');
  });

  it('fails with the resolved path and without leaking secret contents', () => {
    let message = '';

    try {
      readDbPasswordFile('secrets/missing_password', repositoryRoot);
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toBe(
      `DB_PASSWORD_FILE could not be read: ${join(
        repositoryRoot,
        'secrets',
        'missing_password',
      )}`,
    );
    expect(message).not.toContain(SYNTHETIC_PASSWORD);
  });

  describe('DatabaseService password precedence', () => {
    function createService(values: Record<string, string>): DatabaseService {
      const configService = {
        get: (key: string) => values[key],
      };

      return new DatabaseService(configService as never);
    }

    function poolPassword(service: DatabaseService): unknown {
      return (service as unknown as { pool: { options: { password: unknown } } })
        .pool.options.password;
    }

    it('prefers an explicit DB_URL password and never reads the file', async () => {
      const service = createService({
        DB_URL: 'postgresql://user:url%20secret@localhost:5432/db',
        DB_PASSWORD_FILE: join(sandbox, 'does-not-exist'),
      });

      expect(poolPassword(service)).toBe('url secret');

      await service.onModuleDestroy();
    });

    it('reads the secret file when DB_URL has no password', async () => {
      const service = createService({
        DB_URL: 'postgresql://user@localhost:5432/db',
        DB_PASSWORD_FILE: join(repositoryRoot, 'secrets', 'db_password'),
      });

      expect(poolPassword(service)).toBe(SYNTHETIC_PASSWORD);

      await service.onModuleDestroy();
    });
  });

  describe('environment file precedence', () => {
    const keys = [
      'S1D_FROM_PROCESS',
      'S1D_FROM_BACKEND',
      'S1D_FROM_ROOT',
      'S1D_SHARED',
    ];

    afterEach(() => {
      for (const key of keys) {
        delete process.env[key];
      }
    });

    it('lists the backend file before the repository-root file as absolute paths', () => {
      expect(buildEnvFilePaths(backendRoot, repositoryRoot)).toEqual([
        join(backendRoot, '.env'),
        join(repositoryRoot, '.env'),
      ]);
    });

    it('prefers process env, then backend/.env, then the root .env', () => {
      writeFileSync(
        join(backendRoot, '.env'),
        'S1D_FROM_PROCESS=backend\nS1D_FROM_BACKEND=backend\nS1D_SHARED=backend\n',
      );
      writeFileSync(
        join(repositoryRoot, '.env'),
        'S1D_FROM_PROCESS=root\nS1D_FROM_ROOT=root\nS1D_SHARED=root\n',
      );
      process.env.S1D_FROM_PROCESS = 'process';

      ConfigModule.forRoot({
        envFilePath: buildEnvFilePaths(backendRoot, repositoryRoot),
      });

      expect(process.env.S1D_FROM_PROCESS).toBe('process');
      expect(process.env.S1D_FROM_BACKEND).toBe('backend');
      expect(process.env.S1D_FROM_ROOT).toBe('root');
      expect(process.env.S1D_SHARED).toBe('backend');
    });

    it('does not load an env file from the parent of the repository', () => {
      writeFileSync(join(sandbox, '.env'), 'S1D_FROM_ROOT=unrelated\n');

      ConfigModule.forRoot({
        envFilePath: buildEnvFilePaths(backendRoot, repositoryRoot),
      });

      expect(process.env.S1D_FROM_ROOT).toBeUndefined();
    });
  });
});

describe('injected Jest backend root validation', () => {
  let sandbox: string;

  beforeEach(() => {
    sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'backend-root-')));
  });

  afterEach(() => {
    rmSync(sandbox, { recursive: true, force: true });
  });

  it('accepts a directory that contains jest.config.js', () => {
    const backend = join(sandbox, 'dir with spaces', 'backend');
    mkdirSync(backend, { recursive: true });
    writeFileSync(join(backend, 'jest.config.js'), 'module.exports = {};\n');

    expect(detectBackendRoot(undefined, backend)).toBe(backend);
  });

  it('rejects a nonexistent directory', () => {
    expect(() =>
      detectBackendRoot(undefined, join(sandbox, 'missing', 'backend')),
    ).toThrow('is not a directory containing jest.config.js');
  });

  it('rejects a regular file', () => {
    const file = join(sandbox, 'backend');
    writeFileSync(file, 'not a directory\n');

    expect(() => detectBackendRoot(undefined, file)).toThrow(
      'is not a directory containing jest.config.js',
    );
  });

  it('rejects a directory without jest.config.js', () => {
    const backend = join(sandbox, 'backend');
    mkdirSync(backend);

    expect(() => detectBackendRoot(undefined, backend)).toThrow(
      'is not a directory containing jest.config.js',
    );
  });

  it('rejects a jest.config.js that is a directory', () => {
    const backend = join(sandbox, 'backend');
    mkdirSync(join(backend, 'jest.config.js'), { recursive: true });

    expect(() => detectBackendRoot(undefined, backend)).toThrow(
      'is not a directory containing jest.config.js',
    );
  });

  it.each([undefined, null, 42, 'relative/backend', ''])(
    'rejects a missing or non-absolute value: %p',
    value => {
      expect(() => detectBackendRoot(undefined, value)).toThrow(
        'is not set to an absolute path',
      );
    },
  );

  it('ignores the injected value when the module directory is known', () => {
    const moduleDirectory = join(sandbox, 'backend', 'dist', 'config');

    expect(detectBackendRoot(moduleDirectory, '/nonexistent/value')).toBe(
      join(sandbox, 'backend'),
    );
  });
});
