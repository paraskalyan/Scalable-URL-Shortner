# Backend foundation implementation plan

The repository starts with a README, Git ignore rules and project instructions. The deliverable is a runnable NestJS backend foundation for the URL shortener. The requested demonstration features are authentication, a cached user profile and a background job. Short-link creation and redirection would require a separate product specification.

## Approval and progress

Every phase requires explicit approval before any work on that phase, including installing its dependencies. Approval applies to one numbered phase. After each phase, update its row with the date, delivered scope, test commands and results, and any outstanding limitations. Record material design changes here. Follow AGENTS.md to verify, commit and push the scoped changes with the updated plan. Report the commit and pause for approval of the next phase. Resolve build, lint and test failures before declaring completion. Record checks blocked by the environment and distinguish them from passing checks.

| Phase | Status | Completion evidence |
| --- | --- | --- |
| 1. Runtime and HTTP contract | Complete, 2026-12-05 | Node 24.23.0, Nest/Fastify bootstrap, validated environment, safe HTTP defaults, Pino, development Swagger and tooling. Clean npm ci, typecheck, lint, build and six Jest checks passed. Live startup verified in development, test and production. Production npm audit reported zero vulnerabilities. The full audit flagged moderate transitive advisories in development tooling. |
| 2. Persistence | Planned | — |
| 3. Redis, traffic controls and health | Planned | — |
| 4. Identity and profile | Planned | — |
| 5. Background processing | Planned | — |
| 6. Application telemetry | Planned | — |
| 7. Containers and observability services | Planned | — |
| 8. CI, documentation and release verification | Planned | — |

File paths below are proposed. Commit generated lockfiles and migrations alongside the changes that introduce them. Each phase adds its tests and updates the README commands it owns. Run the accumulated lint, strict type check, build and relevant Jest suites at every gate.

## Phase 1 — Runtime and HTTP contract

- **Architecture and decisions.** Build one feature-first modular monolith. Controllers translate HTTP requests, services own business logic, and Nest modules inject infrastructure. Share only concrete cross-cutting behavior under `common/`. Keep API bootstrap callable from end-to-end tests. Use `/api/v1` for business endpoints and reserve unversioned operational routes.
- **Dependencies.** Select an actively supported Node LTS and stable Nest, Fastify, TypeScript and Jest versions together. Check engine ranges, adapter/plugin peer dependencies and deprecations, including compatibility with planned Prisma, BullMQ and telemetry packages. Document the selection and pin the runtime and npm lockfile. Add Nest config, an environment schema validator, class-validator, class-transformer, Swagger, Fastify Helmet and CORS plugins, Pino integration, development pretty printing, ESLint and Prettier.
- **Files.** Create `package.json`, `package-lock.json`, runtime version pin, Nest/TypeScript/Jest/lint/format configs, `.env.example`, `src/{main.ts,app.module.ts}`, `src/config/`, common HTTP filters/pipes, `src/infrastructure/observability/logger.ts` and `test/http.e2e-spec.ts`. Amend `.gitignore` to allow the sanitized example while ignoring real environments.
- **Implementation.** Centralize typed, startup-validated development/test/production configuration. Extend its schema as each dependency lands. Configure prefix, URI version, DTO whitelisting with unknown-field rejection, allowlisted origins, trusted proxy ranges, body size and distinct transport and handler deadlines. Generate or validate bounded correlation IDs. Return normal HTTP bodies and status codes, and a stable error body with status, code, message and request ID. Redact secrets, headers and sensitive bodies in Pino. Restrict production Swagger access. Supply hot reload, debug, build, lint, format, typecheck and test scripts; document conventional commits.
- **Testing and acceptance.** A clean npm install from the lockfile builds and starts in development and test environments. Use Fastify injection and a test-only controller to check 404, malformed input, extra fields, oversized bodies, timeouts, headers, CORS and correlation IDs. Invalid production settings fail at startup without printing their values. Confirm production errors hide stacks and Swagger describes versioned routes.

## Phase 2 — Persistence

- **Architecture and decisions.** PostgreSQL is authoritative. Feature services use an injected Prisma client and explicit transactions. Budget connection pools across all API and worker replicas, reserving capacity for migrations and administration.
- **Dependencies.** Phase 1, PostgreSQL, matching Prisma CLI/client and the supported PostgreSQL driver/adapter for the chosen release. Use Testcontainers for real database tests.
- **Files.** Add `prisma/schema.prisma`, `prisma/migrations/`, `prisma/seed.ts`, Prisma configuration, `src/infrastructure/database/`, `src/modules/users/`, `src/common/utils/pagination.ts`, `compose.yaml` and database integration tests. Extend config, example environment and npm scripts.
- **Implementation.** Introduce a user ID, normalized unique email, password hash, role and timestamps. Use database constraints for uniqueness and indexes matching query order. Provide bounded cursor pagination with stable tie-breaking, next cursor and has-more metadata. Connect and disconnect through Nest lifecycle hooks. Set pool size, acquisition and query timeouts; document runtime pooled connections versus migration connections. Provide repeatable development/test seeding with credentials supplied at runtime.
- **Testing and acceptance.** Apply committed migrations to empty and already-migrated disposable databases, seed twice, test concurrent email uniqueness, transaction rollback and page boundaries with equal sort values. Isolate test schemas or databases per suite/worker. Verify shutdown releases connections. Document local migration creation and serialized production migration deployment.

## Phase 3 — Redis, traffic controls and health

- **Architecture and decisions.** Redis is optional for profile caching and critical for distributed abuse controls and queues. PostgreSQL and Redis both participate in API readiness as required. Liveness reflects only process health.
- **Dependencies.** Phases 1–2, ioredis, Nest Terminus, and a Nest-compatible throttling guard with atomic Redis storage. Add Redis to local Compose.
- **Files.** Create `src/infrastructure/redis/`, `src/common/guards/rate-limit.guard.ts`, `src/modules/health/`, Redis integration and health end-to-end tests. Update Compose, configuration and README.
- **Implementation.** Namespace keys by environment and purpose. Implement cache-aside reads with TTL jitter, explicit invalidation, bounded concurrent misses and short dependency deadlines. Use bounded backoff with jitter and a circuit breaker around optional cache calls. Apply shared rate limits with atomic expiry and trusted client identification. Bound in-flight work. During shutdown, mark unready, drain within a deadline, then release clients.
- **Testing and acceptance.** Two API instances share one limit and return 429 on exhaustion. Auth traffic must fail closed with a service error during limiter failure. Test breaker recovery, TTL, invalidation and fallback. Stop each dependency independently and verify `/health/ready` returns 503 while `/health/live` remains 200. Check recovery and bounded shutdown.

## Phase 4 — Identity and profile

- **Architecture and decisions.** Use short-lived signed access JWTs and opaque, high-entropy rotating refresh tokens. Persist only refresh-token digests and session metadata. Use bearer authentication and a token response over TLS for the initial client contract. Only successful login/refresh responses carry issued tokens; disable caching on them. Explicitly select public user fields.
- **Dependencies.** Phases 1–3, Argon2id, Nest JWT support and Node cryptography. Validate signing material, issuer, audience and lifetimes at startup.
- **Files.** Add `src/modules/auth/`, auth guards and public/current-user/roles decorators under `src/common/`, profile controller/service in `src/modules/users/`, refresh-session schema and migration, auth/profile tests and OpenAPI definitions.
- **Implementation.** Provide register, login, refresh and logout under `/api/v1/auth`, plus authenticated GET/PATCH `/api/v1/users/me`. Normalize emails, cap password input, hash with tuned Argon2id, return generic login failures, and apply stricter distributed limits to auth endpoints. Default routes to authenticated, explicitly mark public routes and enforce roles on privileged operations. Reject client-supplied role and identity fields. For rotation, atomically consume an unexpired, unrevoked digest and insert the successor in one transaction. Serialize rotation and family revocation; reject consumed tokens, with documented family revocation on reuse and reauthentication after racing retries. Logout revokes the family. Document the remaining access-token lifetime. Cache only a safe profile projection and invalidate after successful updates. Bound staleness with TTL and guard against late stale cache fills.
- **Testing and acceptance.** Verify registration conflicts, hashes at rest, expiry, signature/issuer/audience, 401 versus 403, role checks, logout, replay and simultaneous refresh across instances. At most one successor is issued; revoked families cannot rotate. Check rollback on insert failure. Verify separate users cannot read each other's cached profiles, updates invalidate correctly, and cache failure falls back to PostgreSQL. Inspect logs and responses for sensitive fields. Document auth flows, cache stampedes and stale reads.

## Phase 5 — Background processing

- **Architecture and decisions.** Run API producers and a separately bootstrapped Nest worker from one codebase. Demonstrate an admin-triggered user-count snapshot that stores an aggregate result. Scope an idempotency key to principal and operation; retries return the same job reference.
- **Dependencies.** Phases 2–4, BullMQ and dedicated Redis connections with producer/worker-specific retry settings.
- **Files.** Add `src/worker.ts`, `src/infrastructure/queue/`, `src/jobs/user-count-snapshot/`, a protected snapshot controller, job request/result migration, worker scripts and queue integration tests.
- **Implementation.** Persist the request and dispatch intent in one transaction. A bounded dispatcher retries pending sends with a stable job ID. Return 202 after durable acceptance; expose status by ID to authorized callers. Make result writes unique by request ID so redelivery has one durable effect. Configure concurrency, backlog limits, retries, exponential backoff with jitter, cancellable execution deadlines, bounded failed-job retention and terminal dead-letter inspection/redrive. Log lifecycle transitions without payloads. Stop accepting work before draining workers. Retry only operations safe to repeat.
- **Testing and acceptance.** Run API and worker independently. Repeat concurrent submissions with one key, interrupt dispatch, restart a worker around result persistence, force transient and terminal failures, and redrive. Verify one result, bounded retries and retention, role restrictions, overload behavior and graceful termination.

## Phase 6 — Application telemetry

- **Architecture and decisions.** Share instrumentation across processes and initialize the OpenTelemetry SDK before Nest, Prisma, Redis or BullMQ imports. Use internal scrape endpoints for each process and asynchronous OTLP trace export.
- **Dependencies.** Phases 1–5, compatible OpenTelemetry Node SDK, instrumentations and OTLP exporter, prom-client and existing Pino. Validate actual driver tracing support for the pinned Prisma version.
- **Files.** Add `src/infrastructure/observability/{instrumentation,metrics}.ts`, HTTP instrumentation, database/cache timing and job instrumentation; update both launch commands, config and telemetry tests.
- **Implementation.** Correlate request/job logs with trace and span IDs, elapsed time and sanitized error stacks. Propagate W3C trace context through queued metadata. Trace HTTP, database and Redis operations and representative business spans; use explicit spans where automatic coverage is unavailable. Configure sampling. Export request count, status/error rate, duration histogram and active requests; CPU, memory and event-loop lag; database/Redis latency; queue depth, job duration and success/failure counts. Use bounded route templates, operations and queue names as labels. Assign queue-depth collection to avoid double-counting replicas.
- **Testing and acceptance.** Inspect a request-to-worker trace, matching JSON logs and metric samples after success and failure. Confirm IDs, raw URLs, SQL parameters, tokens and emails never become metric labels. Exercise exporter failure and verify business requests still complete within their budgets. Verify shutdown flushes within a deadline.

## Phase 7 — Containers and observability services

- **Architecture and decisions.** Build one multi-stage, non-root production image with separate API/worker commands. Use an optional Compose observability profile. Keep scrape, storage and collector endpoints private; bind local dashboard access to loopback and document authenticated production access.
- **Dependencies.** Phases 1–6, Docker Compose, PostgreSQL, Redis, OpenTelemetry Collector, Prometheus, Grafana, Tempo, Loki and Grafana Alloy for collecting container logs. Pin compatible supported images.
- **Files.** Add `Dockerfile`, `.dockerignore`, observability configs under `docker/`, Grafana provisioning and dashboard JSON, Prometheus alert rules and deployment notes. Extend `compose.yaml`.
- **Implementation.** Include persistent volumes, service health checks, resource limits, isolated networks and a one-shot migration entry point. Route traces via Collector to Tempo, logs via Alloy to Loki, and metrics via Prometheus scrapes. Provision Grafana data sources and dashboards for traffic, error rate, p50/p95/p99 latency, CPU/memory, database/Redis latency and queue performance. Include example sustained error-rate, latency and resource-exhaustion alerts with actionable descriptions.
- **Testing and acceptance.** Build the production image; verify runtime UID, migrate and start the core stack. Scale API and worker replicas, check readiness, shared sessions/limits and shutdown. Enable the profile, generate traffic and jobs, confirm populated panels, linked traces/logs and valid alert rules. Verify storage persists across restarts, secret files are excluded from image context and internal observability ports are private.

## Phase 8 — CI, documentation and release verification

- **Architecture and decisions.** Validate every pull request and push on clean GitHub-hosted runners. Production deployment requires separate authorization. README serves as the entry point for developers and operators.
- **Dependencies.** Phases 1–7, GitHub Actions, npm lockfile, Docker-enabled runners, Jest/Testcontainers and dependency vulnerability auditing.
- **Files.** Add `.github/workflows/ci.yml` and focused runbooks in `docs/`; complete `README.md`, review `.env.example` against the typed schema and finish this progress record.
- **Implementation.** Run npm ci, Prisma validation/generation, lint, typecheck, unit/integration/end-to-end suites, application build, production dependency audit and Docker build/smoke test. Use disposable CI databases, runtime-generated test secrets and minimum workflow permissions. Document architecture, stack decisions, directory map, environment variables, setup/debug scripts, migrations, Swagger, auth, queue operations, observability and Grafana access. Include four Mermaid diagrams covering request, auth, job and telemetry flows. Document horizontal scaling, pool/worker budgets, critical versus degradable dependencies, TLS termination, load balancing, secret rotation, backups/restore and migration rollout.
- **Testing and acceptance.** Rehearse the README from a clean checkout. Verify API and worker startup, representative auth/profile/job requests, dashboards and test isolation. Verify CI passes on the pushed revision and review audit findings before sign-off. Supply the final architecture and endpoint inventory, exact startup/test commands, observed results, unverified items and remaining production considerations. Update this plan with closure evidence.
