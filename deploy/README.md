# Deployment preparation

The Compose configuration builds the frontend and backend separately and keeps PostgreSQL in a named volume. The frontend proxies `/api` to the backend, so the API key and database URL stay server-side. It binds to `127.0.0.1:8080`; put a TLS-terminating reverse proxy in front of it before exposing it publicly. Production session cookies require HTTPS. Set `CLIENT_URL` to the exact public HTTPS origin, without a trailing slash.

Before running, provide `POSTGRES_PASSWORD`, `DATABASE_URL`, and `CLIENT_URL` through the deployment environment or a secret manager. `DATABASE_URL` must use `database` as its host and the same database name, user, and password as the database service; percent-encode reserved characters in the URL. `OPENAI_API_KEY` and `OPENAI_MODEL` are optional server-only variables. Do not commit a real environment file or embed credentials in the frontend.

Build and start with `docker compose up --build -d`. The backend applies migrations before starting. Check `/api/health` and `/api/ready` through the public origin. Register an account and use `docker compose exec backend npm run grant-admin -- USER_EMAIL` to grant the first administrator; this command requires deployment-operator access. Back up the PostgreSQL volume independently and test restores before relying on it.

The in-process event stream does not synchronize across multiple backend replicas. Use a single backend instance until a shared event broker is implemented. Session and API rate limits use process memory and need a shared store when scaling. Review the main README for current feature limitations before exposing the application.
