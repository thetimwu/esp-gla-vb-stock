# Local Development and Reloading

This guide covers the two supported local workflows:

- **Host development:** run the backend and frontend with npm for automatic source reloads.
- **Compose development:** run the integrated stack in Docker and rebuild only the service whose source changed.

Run commands from the repository root unless a command explicitly changes directory. Do not share or paste `.env` contents, passwords, session secrets, or database credentials into chat or logs.

## Start the database

Start PostgreSQL once and check that it is healthy:

```sh
docker compose up -d postgres
docker compose ps
```

PostgreSQL uses the named `postgres_data` volume. Routine code reloads do not require restarting PostgreSQL. Do not use `docker compose down -v`, `docker volume rm`, or prune commands when refreshing application code.

## Host development with automatic reload

This is the most convenient workflow while actively editing source. Install dependencies once per package, then use a terminal for each service.

### Backend

```sh
cd backend
npm ci
npm run dev
```

The backend's `dev` script runs `tsx watch src/server.ts`; backend source changes restart the development server automatically. The local backend reads database settings from the root `.env`.

### Frontend

In a second terminal:

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Vite provides hot module replacement as frontend files change. Open <http://localhost:5173>. The example frontend configuration proxies `/api` requests to the host backend at `http://127.0.0.1:3000`.

If the frontend reports a proxy connection error, check that the host backend is running and that `API_PROXY_TARGET` in `frontend/.env` points to it. Do not put credentials in frontend environment variables.

## Compose workflow

The Compose backend is a compiled production image and neither application service mounts the source tree. Editing files alone therefore does not update the running Compose containers; rebuild and recreate only the affected service.

### Backend source changes

From the repository root:

```sh
docker compose up -d --build --force-recreate --no-deps backend
```

This builds the backend image and recreates only the backend container. `--no-deps` prevents Compose from starting or recreating PostgreSQL. It does not remove or reset the database or its named volume.

Check startup and database health:

```sh
docker compose ps
docker compose logs --tail=100 backend
curl --fail http://127.0.0.1:3000/api/health
```

Follow logs while debugging:

```sh
docker compose logs --follow --tail=100 backend
```

### Frontend source changes

From the repository root:

```sh
docker compose --profile frontend up -d --build --force-recreate --no-deps frontend
```

This rebuilds and recreates only the frontend container. It keeps the existing backend and PostgreSQL containers running. The Compose frontend proxies `/api` to `http://backend:3000`; browser requests should continue to use the same-origin `/api` path.

Open or refresh <http://127.0.0.1:5173>, then check its container and logs:

```sh
docker compose --profile frontend ps
docker compose logs --tail=100 frontend
```

### Changes to both services

When both frontend and backend source changed, rebuild and recreate each service explicitly:

```sh
docker compose up -d --build --force-recreate --no-deps backend
docker compose --profile frontend up -d --build --force-recreate --no-deps frontend
```

Check both services after the second command:

```sh
docker compose --profile frontend ps
docker compose logs --tail=100 backend frontend
curl --fail http://127.0.0.1:3000/api/health
```

If the frontend was not previously started, its first start may need the backend to be healthy:

```sh
docker compose --profile frontend up -d frontend
```

Compose then starts any required dependencies that are not already running. This is different from the service-only refresh commands above.

## Database schema changes

Ordinary frontend or backend code edits do not require migrations. Only run migrations when a reviewed TypeORM migration changes the database schema.

Before any migration, confirm that the effective database target is the intended development or disposable test database. Migrations are not run automatically at backend startup.

The documented Compose migration command is:

```sh
docker compose run --rm backend npm run migration:run
```

The command uses the database configuration resolved by Compose and may start its declared PostgreSQL dependency. Do not run it against production or an E2E database by accident. Never enable TypeORM `synchronize` to avoid reviewing a migration.

## Checks before asking an AI assistant for help

Provide the assistant with the relevant source files, the command you ran, and the non-secret error output. State which workflow you use (host or Compose), which service changed, and whether a database schema change is involved. Ask it to:

- inspect the project scripts and Compose service configuration first;
- propose or run only the smallest relevant checks;
- rebuild/recreate only the service that needs the change;
- preserve database contents and named volumes; and
- avoid printing or requesting `.env` values, credentials, or session data.

Never paste passwords, tokens, full environment dumps, or database connection strings containing credentials into a prompt. If an error includes a secret, redact it before sharing.

## Quick reference

| What changed | What to do |
| --- | --- |
| Host-based backend source | `tsx watch` reloads it automatically |
| Host-based frontend source | Vite hot-reloads it automatically |
| Compose backend source | `docker compose up -d --build --force-recreate --no-deps backend` |
| Compose frontend source | `docker compose --profile frontend up -d --build --force-recreate --no-deps frontend` |
| Database schema | Review and apply the matching TypeORM migration separately |
| App code only | Do not restart PostgreSQL or alter its volume |
