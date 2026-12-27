# Krikbuzz Live API

The API uses Neon PostgreSQL through Prisma 7 and the PostgreSQL driver adapter. The home page, live match preview and `/match/demo` share the same simulated India vs Australia T20. The server owns the score and advances play even when no browsers are connected.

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
| SIMULATION_INTERVAL_MS | Milliseconds between automatic starts, default `1800`, range 100–3000. |
| SIMULATION_RESTART_MS | Delay to show a result, default `15000`, range 0–60000. |
| AI_PROVIDER | AI provider name. Supported now: `gemini`; use `mock` for provider-free tests. |
| GEMINI_API_KEY | Server-only Gemini API key. Never expose it to the frontend. |
| GEMINI_MODEL | Gemini text model, default `gemini-3.5-flash-lite`. |
| AI_ENABLED | Set `true` to call Gemini; `false` uses deterministic/rule-based fallbacks. |
| AI_TIMEOUT_MS | Gemini request timeout, default `10000`, range 500–30000. |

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

Stop any older simulator before deploying. The second migration adds `Ball.scoreAfter` and fills the new field from recorded deliveries, partitioned by match, cycle and innings. The seed creates `demo`, both teams' players and the first innings. Repeating it preserves existing play. The API can also initialize a missing demo after migrations.

5. In a second terminal from the repository root run `Set-Location frontend`, `npm.cmd ci`, then `npm.cmd run dev`. Visit `http://localhost:5173`. Vite proxies `/api` and `/ws`. Check `http://localhost:4000/api/health` for persistence `neon`. Use HTTPS/WSS and proxy WebSocket upgrades in production.

## Simulation and recovery

India bat first. Each side receives up to 120 legal balls or ten wickets. The five frontline bowlers rotate each over. Wides and no-balls add one extra and repeat the ball number. The next legal delivery after a no-ball is a free hit. Bowled is the only modeled dismissal, so a bowled outcome on a free hit scores a dot. Equal final scores produce a tie. A completed game pauses for the result and then starts a fresh `runId` under the same `demo` ID.

The timer and admin endpoint share one in-flight write. Each write compares the current run and revision in PostgreSQL. A competing writer reloads the winning snapshot and follows it until progress stops. The server broadcasts after the commit. If a database failure interrupts play the next tick tries again. The unique match-wide sequence prevents a repeated commit after a lost acknowledgement.

At log level `info`, each committed ball reports `seq`, `runId`, `processingMs` for scoring and publication, `writeMs` for persistence, and `totalMs`. Compare consecutive log timestamps to measure the observed delivery interval. Slow writes delay the next tick to avoid overlap. Press Ctrl+C to drain any pending write before disconnecting.

## Phase 4 verification

The configured Neon database passed Prisma validation and migration status with both migrations deployed. The disposable PGlite/PostgreSQL integration test passed rollback, competing writers, cross-cycle history, prediction settlement and backend-hydration recovery. All 24 backend tests, backend TypeScript build and ESLint, and frontend TypeScript/build and ESLint passed.

An existing Neon smoke run produced 166 automatic-delivery write samples. The write median was 293.23 ms, P95 was 530.79 ms and the maximum was 5695.06 ms. The observed delivery interval had a median of 1.81 s, P95 of 1.89 s and maximum of 5.70 s. The maximum values include transient database/connection latency; normal automatic cadence stayed within the three-second target. Restart recovery resumed the persisted match revision and continued the existing live cycle.

## Phase 5 AI verification

Phase 5 uses the official `@google/genai` JavaScript SDK behind a modular `AIService`. Gemini can generate enhanced delivery commentary, match insights and grounded Ask the Match answers. The simulator and immediate commentary do not wait for AI: deliveries are persisted and broadcast first, then significant events are processed asynchronously.

The backend loads `.env` using `dotenv`; inherited process environment values take precedence over file values. On 2026-12-27 the configured key returned HTTP 200 from Google's models endpoint, which listed `gemini-3.5-flash-lite` with `generateContent` support. Live text generation was then verified for simulator commentary, Ask the Match, match insights and chat moderation using that model. The AI moderation parser accepts Gemini's JSON response wrapped in a Markdown code fence. AI is enabled in local, example and Render configuration; deterministic/rule-based fallbacks remain active whenever Gemini is unavailable or returns an unusable response. Mock/provider-free tests cover those fallback paths.

The Phase 5 migration adds AI metadata to existing commentary rows, plus `AIConversation` and `AIInsight` tables. It passed isolated PGlite/PostgreSQL migration testing and was deployed non-destructively to Neon; migration status is up to date.

Post-migration Neon smoke testing produced 383 write samples with a median of 343.58 ms and P95 of 883.72 ms. The maximum was 3393.71 ms. Cadence was measured across 422 samples: median 1.82 s and P95 2.30 s. No AI request is allowed to affect the scoring or broadcast path.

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

## Phase 6 live fan features

Authenticated fans can submit one virtual-points prediction for the next unstarted over. Settlements are atomic: the matching prediction row becomes `settled`, a unique `PredictionResult` records exactly one award, and reset/cancellation marks pending picks from the prior run as `cancelled`. Over and innings completion determine the actual bucket.

Leaderboard rankings are deterministic. Each settled prediction contributes points, and users are ordered by points descending, correct predictions descending, settled predictions descending, streak descending and name ascending. The match and global leaderboard expose rank, total points, correct predictions, settled predictions, accuracy and current streak.

Fan chat is match-specific and persisted in Neon. Public history includes approved messages only. Fast rule checks reject links, threats, hate/abusive terms and obvious spam; uncertain messages remain held when Gemini is unavailable. AI moderation is fail-closed and never blocks the cricket simulator. Repeated flooding and duplicate messages receive temporary restrictions. Reports and admin moderation use the existing JWT role system.

The Phase 6 migration adds prediction status, chat moderation status, chat reports and temporary chat restrictions. It was applied to Neon without resetting or deleting existing data.

Gemini was re-tested with the replacement key and returned `API_KEY_INVALID`, so live Gemini moderation remains pending. Deterministic moderation and AI fallback tests cover unavailable providers.

Phase 6 WebSocket events are `prediction:window`, `prediction:settled`, `leaderboard:updated`, `chat:message` and `chat:moderation`. Chat messages are only broadcast after approval.

The short post-Phase-6 Neon sample collected 18 committed deliveries. Write median was approximately 290.71 ms and P95 approximately 1090.93 ms; the median cadence was about 1.82 s. These values remain close to the Phase 5 normal-operation baseline, with transient write spikes observed during concurrent AI fallback attempts.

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
| GET /api/matches/:id/balls?since=0 | public | All cycles, strictly after the cursor, in ascending sequence order |
| GET /api/matches/:id/commentary | public | Rule-based commentary |
| POST /api/matches/:id/predictions | fan or admin | `{"over":2,"bucket":"6-10"}` |
| GET /api/matches/:id/prediction-window | public | Eligible over, countdown and bucket options |
| GET /api/matches/:id/predictions/history | fan or admin | Paginated prediction status and settlement result |
| GET /api/matches/:id/leaderboard | public | Current-run rankings |
| GET /api/leaderboard/global | public | Global settled-prediction rankings |
| GET /api/me | fan or admin | User identity, initials and prediction statistics |
| GET /api/me/stats | fan or admin | Points, rank, accuracy, streak and prediction totals |
| POST /api/me/signout | fan or admin | Stateless sign-out acknowledgement |
| POST /api/matches/:id/chat | fan or admin | `{"message":"Great shot!"}` |
| GET /api/matches/:id/chat | public | Paginated approved match chat history |
| POST /api/matches/:id/chat/:messageId/report | fan or admin | `{"reason":"Spam"}` |
| POST /api/matches/:id/chat/:messageId/moderate | admin | `{"status":"approved","reason":"..."}` |
| POST /api/matches/:id/ask | fan or admin | `{"question":"What is the score?"}` → scorecard answer |
| GET /api/matches/:id/insights | public | Deterministic match statistics with optional AI explanation |
| POST /api/matches/:id/simulate | admin | `{}` advances a ball, optional kind such as `"four"` |

Prediction buckets are `0-5`, `6-10` and `11+`. The first available over is 1. After a delivery, only the following over can be picked. One submission per user, match, run, innings and over is enforced in PostgreSQL. A completed over, including a partial final over, awards ten points for a correct prediction. Unplayed overs earn no points.

Connect with the browser WebSocket API to `ws://localhost:4000/ws?matchId=demo&since=0`. Messages use `{type,data}`. Expect `match:snapshot`, replayed `ball:update` events after the exclusive cursor, then live `ball:update`, `commentary:update`, `score:update`, `innings:complete` and `match:complete`. A fresh run starts with a snapshot. Deduplicate by sequence when consuming snapshots alongside events. Fan chat stores messages through HTTP. AI services and chat broadcasting are outside this transport.

Asynchronous AI enhancements use `commentary:updated` with `runId`, `sequence`, revision and the enhanced delivery text. Insight responses use HTTP and include the match revision. AI updates never replace the authoritative score snapshot.

The snapshot and socket replay contain the current cycle. Use the HTTP history endpoint to fill gaps across resets. Each event has the same integer in `seq` and `sequence`, a cycle identifier in `runId`, and the innings totals in `scoreAfter`. To reconstruct a run, pass its ordered deliveries to `replayDeliveries(runId, deliveries, previousRevision)`, where the starting revision is one less than the run's first sequence.

`npm.cmd test` uses deterministic fixtures and an isolated in-memory PGlite database with both migrations. The integration test runs the production Prisma repository against that disposable database, including rollback, competing writers, prediction settlement, recovery and HTTP history. Tests do not connect to Neon.

## Production deployment

The repository includes `render.yaml` for a Render Web Service and `vercel.json` for the frontend. The Render plan and credentials must be configured in the Render dashboard; no paid plan or deployment service is purchased automatically.

Render configuration:

```text
Root directory: backend
Build command: npm ci && npm run build && npm run db:deploy
Start command: npm start
Health check: /api/health
Node.js: 22.23.2
Port: provided automatically through PORT
```

Set `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CLIENT_ORIGIN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_ENABLED`, `AI_TIMEOUT_MS`, and the optional simulator settings in Render environment configuration. `DATABASE_URL` must use the Neon pooler and `DIRECT_URL` the direct Neon endpoint. Both must use verified TLS.

Vercel configuration:

```text
Root directory: repository root
Build command: cd frontend && npm ci && npm run build
Output directory: frontend/dist
Environment: VITE_API_BASE_URL=https://<verified-backend-origin>
Optional: VITE_SOCKET_URL=wss://<verified-backend-origin>
```

Set `CLIENT_ORIGIN` in Render to the exact verified HTTPS Vercel origin. Configure CORS and WebSocket origin validation after the public URL exists. Do not set a Neon URL or JWT/Gemini secret as a `VITE_*` variable.

Neon migrations run through `npm run db:deploy`, using `DIRECT_URL`; reset commands must never be used. The backend acquires a PostgreSQL advisory lock before starting the simulator, preventing concurrent instances from advancing the same demo match.

The configured Gemini key was verified with both the models endpoint and actual `generateContent` requests using `gemini-3.5-flash-lite`. The simulator's asynchronous commentary update, Ask the Match, match insight, and chat moderation all returned Gemini-tagged responses. A regression test covers fenced moderation JSON and malformed output; backend tests, build, lint and Prisma validation passed (27 tests). Keep the key server-side only. If generation fails, the backend logs a sanitized warning and retains its deterministic/rule-based or held-for-review fallback.

The public deployment URLs are not claimed until Vercel and Render are connected, built and verified over HTTPS/WSS.
