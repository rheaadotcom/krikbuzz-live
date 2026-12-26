q# Krikbuzz Live API

The API uses Neon PostgreSQL through Prisma 7 and the PostgreSQL driver adapter. The existing web app still offers its standalone Phase 2 replay at `/match/demo`. The live preview on the home and matches pages subscribes to the backend simulator.

## Set up Neon

1. Use Node.js 22.23.2 and npm. In the Neon Console create a project and choose a branch, database and owner role. Start with an empty development database. Use the **Connect** dialog twice, keeping the same branch, database and role.
2. In the repository root run the following PowerShell commands. The conditional copy preserves an existing file.

```powershell
Set-Location backend
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

3. Edit `backend/.env` locally. Keep the generated secret private. Never put these values in frontend variables, logs or source control.

| Key | Value |
| --- | --- |
| DATABASE_URL | Neon connection string with pooling enabled. Host includes `-pooler`. |
| DIRECT_URL | Connection string with pooling disabled, for Prisma CLI migrations. |
| JWT_SECRET | Random output of the command above, at least 32 characters. |
| JWT_EXPIRES_IN | `1d` by default. Use an integer with s, m, h or d. |
| PORT | `4000` |
| CLIENT_ORIGIN | `http://localhost:5173` or the exact frontend origin without a trailing slash |
| LOG_LEVEL | `info` |

Keep Neon's encoded credentials and channel binding parameter. Use `sslmode=verify-full` for both URLs. The configuration loader upgrades `sslmode=require` to `verify-full` in memory and checks that both URLs target the same endpoint and database. The CLI reads `DIRECT_URL` in `prisma.config.ts`. The runtime and seed use `DATABASE_URL`. The seed does not require a JWT secret. See [Prisma 7 PostgreSQL connection setup](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql).

4. Run these commands from `backend`. Validation and generation work before filling in credentials. Deploy and seed require credentials.

```powershell
npx.cmd prisma validate
npx.cmd prisma generate
npx.cmd prisma migrate status
# Review any pending SQL under prisma/migrations before deploying.
npx.cmd prisma migrate deploy
npx.cmd prisma db seed
npm.cmd run build
npm.cmd run lint
npm.cmd test
npm.cmd start
```

The initial migration creates the schema and constraints. The seed creates `demo`, both teams' players and the first innings. Running it again preserves existing play. The API can also initialize a missing demo after migrations. The migration contains no historical records. For a populated project, plan a separate data import before cutover. Keep one simulator process per database branch. Stop it before running another instance. A completed match resets after 15 seconds with a new run ID, retaining the earlier run in Neon. Ball sequence numbers continue across innings and runs. The live API serves the current run.

5. In a second terminal from the repository root run `Set-Location frontend`, `npm.cmd ci`, then `npm.cmd run dev`. Visit `http://localhost:5173`. Vite proxies `/api` and `/ws`. Check `http://localhost:4000/api/health` for persistence `neon`. Use HTTPS/WSS and proxy WebSocket upgrades in production.

## Startup diagnostics

The server and seed share a readiness check. A query checks the public tables and columns before demo initialization. Transient failures get up to three attempts, with 500 ms and 1 s delays. The six-connection pool allows 15 seconds to acquire a connection. Interactive transactions allow 30 seconds to start and 60 seconds to finish. Reading an existing demo requires no interactive transaction.

| Log code | What to check |
| --- | --- |
| `INVALID_CONFIG` | Check the named keys in `backend/.env` and any process overrides. |
| `P1001` or `ETIMEDOUT` | Check the Neon endpoint, DNS and outbound connectivity. An open TCP port alone does not confirm a successful PostgreSQL login. |
| `SCHEMA_MISMATCH` | Verify the branch, permissions and migration status before applying any pending migration. |
| `P2028` | Check connection acquisition latency and transaction duration. Confirm that only one simulator is running. |
| `EADDRINUSE` | Check which process is listening on the configured port. |

Press Ctrl+C to stop the simulator and drain in-flight work before the Prisma client disconnects.

## Accounts and access

Signup creates a fan only. Send the returned token in `Authorization: Bearer <token>`. Passwords must have at least eight characters and at most 72 UTF-8 bytes. The server uses bcrypt cost 12, verifies token expiration, algorithm, issuer and audience, then checks the user's current database role. To authorize an operator, verify their identity and account first. In the Neon SQL Editor on the same branch run this statement with the intended account's UUID, replacing the placeholder.

```sql
UPDATE "User" SET role = 'admin', "updatedAt" = now()
WHERE id = '<verified-user-uuid>' RETURNING id, email, role;
```

To revoke admin access use `'fan'` instead. No signup field grants privileged access.

## Contract

JSON responses use `{data}` or `{error:{code,message}}`. Only the demo match is currently simulated.

| Method and path | Access | Input or output |
| --- | --- | --- |
| GET /api/health | public | Process and simulator status |
| POST /api/auth/signup | public | name, email, password → user and token |
| POST /api/auth/login | public | email, password → user and token |
| GET /api/matches | public | Match summaries |
| GET /api/matches/:id | public | Current snapshot |
| GET /api/matches/:id/scorecard | public | Innings figures |
| GET /api/matches/:id/balls?since=0 | public | Current-run balls strictly after the sequence |
| GET /api/matches/:id/commentary | public | Rule-based commentary |
| POST /api/matches/:id/predictions | fan or admin | `{"over":2,"bucket":"6-10"}` |
| GET /api/matches/:id/leaderboard | public | Current-run rankings |
| POST /api/matches/:id/chat | fan or admin | `{"message":"Great shot!"}` |
| POST /api/matches/:id/ask | fan or admin | `{"question":"What is the score?"}` → scorecard answer |
| POST /api/matches/:id/simulate | admin | `{}` advances a ball, optional kind such as `"four"` |

Prediction buckets are `0-5`, `6-10` and `11+`. The first available over is 1. After a delivery, only the following over can be picked. One submission per user, match, run, innings and over is enforced in PostgreSQL. A completed over, including a partial final over, awards ten points for a correct prediction. Unplayed overs earn no points.

Connect with the browser WebSocket API to `ws://localhost:4000/ws?matchId=demo&since=0`. Messages use `{type,data}`. Expect `match:snapshot`, replayed `ball:update` events after the exclusive cursor, then live `ball:update`, `commentary:update`, `score:update`, `innings:complete` and `match:complete`. A fresh run starts with a snapshot. Deduplicate by sequence when consuming snapshots alongside events. Fan chat stores messages through HTTP. AI services and chat broadcasting are outside this transport.

Tests use isolated doubles for persistence and real HTTP, bcrypt, JWT and WebSocket code. They do not contact Neon. After deployment, run the seed twice and restart the API to verify that the snapshot and cursor persist on your branch.
