# TaskFlow AI

TaskFlow AI uses a React/Vite frontend, an Express backend and PostgreSQL for authenticated project and task management.

## Local setup

Requirements: Node.js 22 or newer, npm, and a running PostgreSQL database. Install dependencies and apply migrations:

```bash
npm ci
npm ci --prefix server
npm run build --prefix server
cd server
npm run migrate
npm run dev
```

Keep that terminal open. In a second terminal, start the frontend:

```bash
cd /home/ftt/taskflow-ai
npm run dev
```

Open `http://localhost:5173/register` to create an account or `http://localhost:5173/login` to sign in. The development frontend proxies `/api` to the backend at port 5000. If requests return **502**, start the backend with `npm run dev` from the `server` directory, and check its output. A `401` response from `/api/auth/me` before sign-in simply means there is no session yet.

The first account registers as a member. To set up the first administrator, after registering run this privileged command from the `server` directory, using that account's email:

```bash
npm run grant-admin -- user@example.com
```

Sign out and sign in again to refresh the account role. Administrators can manage roles and project membership in Team; other users must register before they can be added. Managers manage their assigned projects, while members see their assigned tasks. Permissions are enforced by the backend. Sessions use an HttpOnly cookie; passwords are hashed on the server.

For password recovery without email delivery, a trusted operator with server and database access can run `npm run password-reset -- user@example.com` from the `server` directory. Open the printed link privately within 20 minutes to set a new password. Each link works once; resetting invalidates the account's sessions. Do not post or share the link publicly. This command is privileged: it can generate a reset link for any account in the database.

## Configuration

The shared dark theme is defined in `src/theme/theme.ts`. Its palette applies to Ant Design and the application's CSS variables, including charts and status colors.

Keep actual secrets in the existing `server/.env`; use `server/.env.example` only as a template. Do not commit credentials.

- `PORT`: backend port, default `5000`.
- `CLIENT_URL`: allowed frontend origin, default `http://localhost:5173`.
- `DATABASE_URL`: PostgreSQL connection URL, for example `postgresql://taskflow:YOUR_PASSWORD@localhost:5433/taskflow`. Percent-encode reserved characters in the username and password and use the actual database port.
- `OPENAI_API_KEY`: server-only API key. The application works without it, but the AI Assistant requires a valid key; restart the backend after adding it.
- `OPENAI_MODEL`: optional model override.
- `NODE_ENV`: use `production` with HTTPS; session cookies become secure.

The database and login role must already exist. For an existing local PostgreSQL installation, `pg_lsclusters` shows its status and port. Start it with `sudo systemctl start postgresql` if needed. A database administrator can create a dedicated login and database with `psql`:

```sql
CREATE ROLE taskflow LOGIN PASSWORD 'choose-a-strong-password';
CREATE DATABASE taskflow OWNER taskflow;
```

Migrations are transactional and record applied versions. Run `npm run build` and `npm run migrate` in `server` after adding migrations. `/api/health` checks the process and `/api/ready` checks database connectivity. For separate frontend and backend origins, `VITE_API_URL` can be set at frontend build time; it is a public URL, never a secret. Cookies are `SameSite=Strict`, so cross-site deployments need additional design and testing.

## Workspace and existing browser data

Projects, tasks, subtasks, dependencies, milestones, users, membership, notifications, comments and activity records are stored in PostgreSQL. A live event stream updates relevant connected clients; it currently operates within one backend process. Notification deadlines are checked while the backend is running. The AI chat history remains local to the browser and is scoped to the signed-in account.

The upgrade does not delete localStorage. An administrator can open Settings, download a browser data backup, map old task assignees to registered accounts or leave them unassigned, and explicitly import local projects, tasks, subtasks, dependencies and milestones. Imported projects belong to that administrator. Legacy team profiles, notifications and AI chats remain in the downloaded backup and are not imported. Import runs in a database transaction and prevents repeated imports of the same data. Review the backup and mappings before importing.

## Checks

```bash
npm run build
npm run lint
npm run build --prefix server
server/node_modules/.bin/tsx --test tests/notifications.test.ts tests/projectProgress.test.ts
node --test server/tests/aiError.test.mjs
```

The auth, workspace and import integration tests create records and require a **disposable**, migrated PostgreSQL database and backend. Set `DATABASE_URL`, `TEST_API_URL` and `TEST_CLIENT_ORIGIN` to that test setup, then run:

```bash
node --test server/tests/auth.integration.mjs server/tests/workspace.integration.mjs server/tests/import.integration.mjs
```

Browser tests also require a disposable database, test backend, test frontend and headless Chrome with DevTools enabled. Set `TEST_FRONTEND_URL`, `TEST_API_URL`, `TEST_CLIENT_ORIGIN`, `TEST_CHROME_URL` and `DATABASE_URL` for that setup, then run `node --test tests/account.browser.mjs tests/workspace.browser.mjs`. Never run these tests against production.

Deployment preparation, environment variables and container commands are described in [deploy/README.md](deploy/README.md). Production deployment and a real OpenAI response must be verified in the target environment; the event stream and in-memory rate limiting need shared infrastructure before scaling to multiple backend instances.
