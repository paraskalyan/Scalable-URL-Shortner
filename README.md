# Scalable URL Shortener

A NestJS backend foundation for a URL shortener. Phase 1 provides the application runtime and shared HTTP configuration. Business routes begin in later phases.

## Get the source

```sh
git clone https://github.com/paraskalyan/Scalable-URL-Shortner.git
cd Scalable-URL-Shortner
```

Keep credentials and API keys in your local environment or a secret manager.

## Local development

Use Node.js 24 LTS (the patch version is pinned in `.nvmrc`) and npm. From the project root run `npm ci`, optionally copy `.env.example` to `.env`, then run `npm run start:dev`. Development Swagger UI is available at `http://127.0.0.1:3000/docs`. Its paths list starts empty. Set `NODE_ENV=production` to disable documentation and use JSON logging.

| Command | Purpose |
| --- | --- |
| `npm run start:debug` | Start the watch process with the Node debugger |
| `npm run build` and `npm start` | Compile and run the built application |
| `npm run lint` and `npm run typecheck` | Check source and tests |
| `npm test` | Run Jest HTTP contract and configuration tests |
| `npm run format` | Format TypeScript sources and tests |

NestJS 11 uses its Fastify 5 adapter. Strict TypeScript and Jest exercise the same bootstrap used by the server. Environment validation lives in `src/config`, shared HTTP behavior in `src/bootstrap.ts` and `src/common`, and request logging in `src/infrastructure/observability`. Future feature controllers use `/api/v1`; fixture endpoints exist only in tests.

## Runtime settings

The defaults in `.env.example` bind the server to loopback. Set `HOST` and `PORT` for the deployment. Set `CORS_ORIGINS` to comma-separated full origins and `TRUSTED_PROXIES` to the actual proxy IP addresses or CIDR ranges. Empty lists trust no origins or proxies. `BODY_LIMIT_BYTES` bounds the payload. `REQUEST_TIMEOUT_MS` limits receipt of the HTTP request; `HANDLER_TIMEOUT_MS` limits the wait for a controller response. Future database and service calls need their own cancellation or deadlines.

Use `LOG_LEVEL` to control Pino output and `NODE_ENV` to select development, test or production. Requests carry an `x-request-id` response header. HTTP errors include `status`, `code`, `message` and `requestId`. Request logs omit bodies, headers and raw URLs.

Use conventional commit messages such as `chore: configure the runtime`. See [the implementation plan](docs/IMPLEMENTATION_PLAN.md) for phase scope and approval gates.
