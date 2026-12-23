# AGENTS.md

Shared engineering instructions for AI coding agents working in this repository.

## 1. Project overview

A full-stack Marketplace portfolio application. Sellers publish products, buyers place authenticated, idempotent orders, inventory is reserved transactionally, and a simulated payment provider completes orders asynchronously. The goal is a production-quality full-stack application.

### Repository structure

- `backend/` — NestJS API (workspace `@marketplace/backend`). Source in `src/`, tests in `test/` (`unit`, `integration`, `e2e`, `contract`), OpenAPI spec in `openapi/openapi.yaml`, Pact files in `pacts/`, architecture rules in `dependency-cruiser.config.mjs`.
- `frontend/` — workspace `@marketplace/frontend`. Currently a placeholder containing only `package.json`.
- `infra/` — Pulumi project, independent from the workspaces. `infra/base/` and `infra/demo/` are separate Pulumi projects with their own manifests and lockfiles.
- Root — `package.json` (workspaces and orchestration scripts), `package-lock.json`, `docker-compose.yml`, `docker/`, `k8s/`, `observability/`, `scripts/`, `demo/`, `.github/workflows/` (CI/CD), `README.md`.

### Implemented backend stack

NestJS, TypeScript, PostgreSQL via TypeORM (with PgBouncer), RabbitMQ, Redis (cache, queue, pub/sub), BullMQ, S3-compatible storage (MinIO locally), Socket.IO and SSE, JWT (RS256) auth with RBAC, transactional outbox, Zod, OpenTelemetry, Prometheus metrics, Pino logging. Tests use Jest, Supertest, Testcontainers and Pact. Quality tooling: ESLint, `tsc`, dependency-cruiser, Redocly.

### Planned frontend stack (NOT installed yet)

Next.js App Router, React, TypeScript (strict), Tailwind CSS, shadcn/ui, TanStack Query, Zustand, React Hook Form, Zod, Vitest, React Testing Library, Playwright. Never describe these as installed or available until they appear in `frontend/package.json`.

### Workspaces and dependencies

- npm workspaces: `backend` and `frontend`. One root `package-lock.json` covers them.
- Install a dependency in the workspace that owns it, e.g. `npm install <pkg> --workspace=backend`.
- `infra/`, `infra/base/` and `infra/demo/` are not workspaces; each keeps its own lockfile. Install there with `npm install` run inside that directory.
- Node version is pinned in `.nvmrc`.

## 2. Communication

- Communicate with the developer in Ukrainian. Never use Russian.
- Write code, identifiers, comments, documentation, commit messages and application UI text in English.
- Keep reports concise and technically accurate.
- Clearly separate verified facts from assumptions.
- Explain meaningful engineering decisions.

## 3. Engineering principles

- Prioritize correctness, security, maintainability and user experience.
- Follow existing repository conventions; prefer simple, explicit solutions.
- Avoid premature abstractions, unnecessary design patterns and unnecessary dependencies.
- Do not duplicate existing functionality.
- Keep changes focused and reviewable; avoid unrelated refactoring.
- Do not hardcode machine-specific paths. Repository paths may contain spaces; quote them.
- Do not rely on undocumented library internals.
- Do not add workarounds that hide defects; fix the root cause.

## 4. Decision autonomy

- Make routine engineering decisions independently, including those obviously covered by the task.
- Ask only when genuinely blocked, when requirements are materially ambiguous, or when an operation needs additional authorization.
- Investigate errors before reporting a blocker.
- Do not re-audit areas already verified without a specific reason.

## 5. TypeScript

- Preserve strict type safety. Avoid `any` and unsafe type assertions.
- Prefer explicit domain types and narrow types.
- Validate external input at runtime.
- Do not suppress TypeScript or ESLint errors without a documented technical justification.
- Avoid non-null assertions where practical.

## 6. Frontend engineering (applies once the frontend is implemented)

- Use the Next.js App Router. Prefer Server Components; keep Client Components small and focused; minimize client-side JavaScript.
- Keep server state, client state and form state separate. Use TanStack Query for client-side server state when appropriate; use Zustand only for genuinely shared client state and never duplicate server data in global stores.
- Keep business logic separate from presentation; extract reusable components only when justified.
- Responsive and mobile-friendly layouts. Follow accessibility best practices: keyboard navigation, visible focus, no invalid nested interactive elements, preserved text selection and copying.
- Provide loading, error, empty and success states where applicable.
- Keep validation in parity with backend contracts, including trimming, whitespace and length limits.
- No hardcoded API URLs. Never expose backend secrets to the browser.
- Consider SEO, metadata and performance.
- Use an intentional, polished visual design suitable for a portfolio.

## 7. Backend engineering

- Preserve NestJS module boundaries and pass the architecture check (`npm run architecture`).
- Maintain API contract compatibility, authentication and authorization.
- Preserve idempotency guarantees, transaction boundaries, and outbox and messaging guarantees. Consider concurrency and race conditions.
- Avoid destructive database changes. Never modify applied migrations; use new migrations for schema changes.
- Preserve existing TypeORM and configuration behavior unless the task explicitly changes it.

## 8. API and shared contracts

- Treat the backend implementation and `backend/openapi/openapi.yaml` as sources to cross-verify; report discrepancies explicitly.
- Do not invent endpoints or response shapes.
- Keep frontend types aligned with actual contracts; prefer generated API types when appropriate.
- Do not introduce a shared package until there is a concrete need.

## 9. Dependencies and workspaces

- Use npm only. Do not introduce other package managers.
- Maintain the root `package-lock.json`; preserve the independent `infra` lockfiles.
- Verify compatibility before installing. No unrelated upgrades.
- Never use `--force` or `--legacy-peer-deps` to bypass conflicts.

## 10. Testing and verification

- After implementation, run the relevant type checking, linting, builds and tests.
- Add meaningful regression tests for defects. Test behavior, not implementation details; include negative and boundary cases.
- Use isolated test infrastructure and avoid developer-specific environment dependencies.
- Never weaken tests or disable quality gates to get a pass.
- Distinguish passing assertions from successful process completion.
- Report skipped or unavailable verification honestly. Use negative regression controls when justified.
- Significant changes require independent review before being considered ready to merge.

### Existing commands (run from the repository root)

| Purpose | Command |
|---|---|
| Install | `npm ci` |
| Type check | `npm run typecheck` |
| Lint | `npm run lint` |
| Architecture rules | `npm run architecture` |
| Env example consistency | `npm run check:env` |
| Build | `npm run build` |
| Dev server | `npm run start:dev` |
| Unit tests | `npm run test:unit` |
| Integration tests (use Testcontainers, need Docker) | `npm run test:integration` |
| E2E tests | `npm run test:e2e` |
| Contract tests | `npm run test:contract`, `npm run verify:provider` |
| Migrations | `npm run migrate:show`, `npm run migrate`, `npm run migration:generate` |
| OpenAPI contract gate | `npm run gate:contract` |
| Infra type check | `npm run typecheck` inside `infra/` |

All scripts above exist in `package.json` and delegate to the `backend` workspace except `gate:contract` and the infra check. The root also contains many `demo:*`, `up`/`destroy`, `cluster:*` and `image:build` scripts that touch Docker, Kubernetes or cloud resources; see `package.json` and do not run them without need and authorization. The frontend currently has no scripts. Do not assume `dev`, `build`, `test` or `lint` commands for it until they are added.

## 11. Security and data protection

- Never expose credentials, private keys or tokens.
- Do not read private environment or secret files (e.g. `.env*`, `.npm_token`, `secrets/`) unless explicitly authorized and necessary. Prefer tracked examples such as `backend/.env.example` and synthetic fixtures.
- Do not commit secrets or generated artifacts.
- Do not modify persistent databases or delete Docker volumes without approval.
- Do not deploy or mutate external infrastructure without explicit authorization.
- Treat all external input as untrusted. Preserve authentication and authorization checks.

## 12. Git workflow

- Before changing anything, inspect the current branch and the staged, unstaged and untracked files.
- Preserve existing user modifications; never discard unrelated changes.
- Do not stage, commit, push, merge, rebase or switch branches without explicit authorization.
- Do not use destructive Git commands.
- Prefer focused, atomic commits when committing is authorized.

## 13. Development workflow

1. Understand the task and the relevant existing code.
2. Identify dependencies and risks.
3. Implement the smallest complete solution.
4. Add relevant tests and verify.
5. Perform a focused self-review.
6. Report remaining risks and limitations.

If a read-only review mode is requested, do not modify files.

## 14. Token and context efficiency

- Read only relevant files and documentation; avoid repeated full-repository audits.
- Reuse verified context and run targeted verification where appropriate.
- Keep reports short. Never sacrifice correctness, security or necessary test coverage to save tokens.

## 15. Completion reporting

Reports normally include: summary of changes, important engineering decisions, files changed, verification results, remaining limitations or blockers, and a recommended next action when relevant. Never claim verification without evidence.
