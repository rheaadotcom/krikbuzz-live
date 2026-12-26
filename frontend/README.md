# Krikbuzz Live

Every Ball. Every Moment. Live.

Krikbuzz Live is a responsive cricket match centre with a React + TypeScript frontend. The landing page can connect to the existing Node.js simulator. The Phase 2 match centre uses an independent fictional replay and works without that service.

## Phase 2 match centre

From `frontend`, run `npm ci` and `npm run dev`, then open [the match centre](http://localhost:5173/match/demo). India start at 156/3 after 16.2 overs, chasing Australia's 184/6. Use **Next ball** to play the final 22 deliveries. **Reset demo** appears at full time and clears local interactions. Reloading also resets the replay.

- Overview includes both innings of commentary, newest first. Focus the list to scroll with the keyboard. Times are scripted in IST. Replay the latest shot, cycle the camera or reset the view. The paths are illustrations. Reduced motion and unavailable WebGL 2 select a static field diagram.
- Scorecard and Analytics use the same deliveries. Open the innings summaries and each chart's **View data** table for details. The latest over and phase can be partial. All 240 balls are legal with zero extras in this fixture.
- Predictions lock on submission. Pick 0–5 for over 18 and advance ten deliveries to see the local ten-point award and updated fixture ranking. Fan chat uses local link filtering and a three-second cooldown. Ask the Match answers suggested questions using the score at submission. No messages, predictions or questions leave the page.
- On small screens scroll the match tabs sideways. The score remains visible while scrolling and the player strip can be collapsed.

`src/centre/fixture.ts` supplies outcomes, strike changes, commentary and scorecards. `fanData.ts` contains sample fans, messages, scoring rules and preview answers. `src/live/contract.ts` defines an unused fetch client for health, signup, login, matches, balls since a sequence, predictions, leaderboard, chat, ask and simulate. Its native WebSocket factory uses `/ws?matchId=…&since=…`. Callers own event parsing and closing the socket. Confirm payload schemas, authentication, event ordering and server scoring before connecting it. The existing Socket.IO simulator described below uses a separate protocol.

Run `npm run build` (strict TypeScript and Vite), `npm run lint` and `node --experimental-strip-types --test test/replay.test.mjs` on Node 22.23.2. The replay checks reconcile both innings after every ball.

Screenshots show the [desktop](../previews/phase2/1440.jpg), [tablet](../previews/phase2/768.jpg), [phone](../previews/phase2/390.jpg), [scorecard](../previews/phase2/Scorecard1440.jpg), [analytics](../previews/phase2/Analytics1440.jpg), [WebGL fallback](../previews/phase2/disabled.jpg) and [reduced motion](../previews/phase2/reduced.jpg).

## Matte Black and Electric Lime

The eight routes share the palette in `src/index.css`. Team flag colors are scoped to `.team` in `src/score.css`. The stadium lights and red leather use material tokens in `src/scene/stadium.css`, shared with Three.js through `src/scene/palette.ts`. Electric lime marks primary actions, selected controls and key match figures. Green indicates live status and red identifies wickets or errors. The flags, leather and grass retain their own colors. The match score is simulated in the backend; community content remains sample data.

| Role | Color |
| --- | --- |
| Page, card, raised surface | `#080A09`, `#151917`, `#1D2420` |
| Primary text, secondary text | `#F5F5F5`, `#929A94` |
| Dividers | `#2B332D` |
| Accent, wicket or error, live | `#C5F82A`, `#FF4545`, `#22C55E` |

Dark text on a lime button has a contrast ratio of 15.9 to 1. Secondary text on the raised surface has a ratio of 5.5 to 1.

The [desktop](../previews/1440.jpg), [tablet](../previews/768.jpg) and [phone](../previews/390.jpg) hero captures show the interactive Three.js scene. The night stadium is original AI-generated artwork. The moving ball, leather grain, seam and stitches are rendered separately in Three.js.

View the full page in Chrome at [1440px](../previews/lime/1440.jpg), [768px](../previews/lime/768.jpg) and [390px](../previews/lime/390.jpg). The [match preview](../previews/lime/demo.jpg) shows an active prediction and selected question. These captures use reduced motion to show the static stadium composition. The earlier Phase 1.5 screenshots below are historical comparisons.

## Run locally

Use Node.js 22.23.2 (the tested version) and npm. The API and frontend run in separate terminals; Vite proxies `/api` and `/socket.io` to `http://127.0.0.1:4000`.

Terminal 1, start the backend:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
npm run dev
```

Terminal 2, start the frontend:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local Vite URL (normally `http://localhost:5173`). With no Supabase values set, the backend uses in-memory persistence. If the API is unavailable, the frontend keeps the existing demo presentation and shows an offline/reconnecting state.

## Architecture

- `backend/src/` separates environment configuration, Express routes/controllers, services, middleware, Socket.IO, domain types and utilities.
- `backend/src/services/matchEngine.ts` applies validated deliveries, strike rotation, extras, wickets, scorecards, run rates, innings transitions, chase results and run IDs. The `demo` simulation generates a delivery every three seconds and restarts 15 seconds after a result.
- `backend/src/services/matchService.ts` owns the current match, serializes persistence writes, and publishes typed match updates. `MemoryEventStore` is the default; `SupabaseEventStore` persists balls, innings and match state when both server credentials are present.
- `frontend/src/live/` owns one shared REST + Socket.IO connection for the app. It joins the `demo` room on connect/reconnect, ignores stale snapshots, and falls back to the local sample when the backend is offline.
- The home and match scoreboards consume the live match snapshot. The match detail shows recent ball commentary, batter strike rates and bowler economy. Ask AI answers and community/prediction samples are still scripted; no paid AI or user services are called.

## REST API

Every successful endpoint responds as `{ "data": ... }`; failures use `{ "error": { "code": "...", "message": "..." } }`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Backend, simulator and persistence status |
| GET | `/api/matches` | Available match summaries |
| GET | `/api/matches/:id` | Match snapshot |
| GET | `/api/matches/:id/scorecard` | Innings batting and bowling figures |
| GET | `/api/matches/:id/balls` | Ball-by-ball delivery history |
| GET | `/api/matches/:id/commentary` | Commentary history |

The current supported match ID is `demo`.

## Real-time events

Connect to Socket.IO at the backend origin and emit `match:join` with `{ "matchId": "demo" }`. The server responds with `match:snapshot`, then publishes `ball:update`, `score:update` and `commentary:update`. Innings and results publish `innings:complete` and `match:complete`. Emit `match:leave` to leave the room. Clients rejoin after reconnect and receive a fresh snapshot.

## Environment variables

| Variable | Location | Purpose |
| --- | --- | --- |
| `PORT` | Backend | API port; defaults to `4000` |
| `CLIENT_ORIGIN` | Backend | Allowed frontend origin; defaults to `http://localhost:5173` |
| `LOG_LEVEL` | Backend | Pino log level; defaults to `info` |
| `SUPABASE_URL` | Backend | Optional Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend only | Optional private server key; keep out of frontend variables and source control |
| `VITE_API_BASE_URL` | Frontend | Optional public API origin; empty uses the Vite proxy |
| `VITE_SOCKET_URL` | Frontend | Optional public Socket.IO origin; empty uses the API origin/current origin |

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` when configuring values. Never put the Supabase service-role key in a `VITE_*` variable. To enable PostgreSQL persistence, apply [`20261222000000_phase2_match_foundation.sql`](../backend/supabase/migrations/20261222000000_phase2_match_foundation.sql) to the Supabase project, then set both Supabase variables in the backend environment. Credentials and migrations are not included.

## Build, lint and tests

Run these commands from their respective directories:

```sh
# backend
npm run lint
npm test
npm run build

# frontend
npm run lint
npm run build
```

Backend tests cover cricket scoring, strike rotation, extras, wickets, innings/target transitions, automatic restart, REST responses and Socket.IO reconnects. Frontend build checks strict TypeScript and writes the static app to `dist/`.

## Explore the demo

| Route | What to try |
| --- | --- |
| / | Explore the stadium, match preview, planned features and walkthrough. |
| /matches | Open the live simulated fixture. |
| /match/demo | Advance the offline T20 replay, inspect the pitch, commentary, scorecards and charts, and try the four fan panels. |
| /predictions | Select or change a run range. The pick resets when leaving the page. |
| /leaderboard | Inspect the sample rankings and fan comments. |
| /ask | Choose a question to reveal a prewritten answer. |
| /login and /signup | Read the account preview and continue without signing in. |

## Implementation

- `src/App.tsx` contains the responsive navigation, page shell and lazy route boundary. `src/SecondaryPage.tsx` maps the secondary routes. The interface uses Tailwind CSS and custom CSS, Lucide icons, Framer Motion interactions and GSAP scroll reveals.
- `src/live/` contains the shared live match provider, Socket.IO connection and offline fallback. `src/demo.ts` retains scripted Ask AI answers and fallback values. `src/Score.tsx`, `src/Experience.tsx` and `src/Previews.tsx` render the score, predictions, assistant and community examples.
- `src/scene/` contains the lazy-loaded Three.js scene using React Three Fiber and Drei. The stadium art lives in `public/scene/`. The scene pauses offscreen and in hidden tabs. Reduced motion, data saving, limited device resources and missing WebGL 2 select a static composition.

To check the fallback, enable reduced motion in browser emulation and reload the home page. Confirm that the ball and stadium remain visible with no WebGL canvas. Also try keyboard navigation, the mobile menu, direct visits to each route and resizing from 320px to desktop.

## Later phases

Paid Gemini commentary/Ask Match, moderation, authentication, user predictions, chat and leaderboard APIs remain future work. Their service interfaces and PostgreSQL tables are prepared, but those features are not enabled. The demo match is simulated data, not a real scoring feed.

## Phase 1.5 visual audit

The first production review used Chrome at 1440 × 900, 768 × 1024 and 390 × 960. The two-line headline, close-up ball, burnt-orange accents and dark stadium were retained. The desktop preview gave the score little more weight than the team names, and its chase equation only appeared on the detail route. On tablet, the space above and below the headline left the score isolated. At phone width the menu button and header CTA were under 44px high. Below the hero, equally weighted headings and two matching panels made it difficult to distinguish the prediction from the sample answers.

The previous scene built a 2048 × 1024 texture and drew 80,000 grain marks on the main thread. It reacted to the pointer but had no scroll choreography. The original entry bundled every route with the animation libraries. The original scene chunk combined the Three.js engine, renderer and scene components.

### Screenshot comparison

Full-page captures use the same viewport dimensions and reduced motion for both revisions so the ball pose and reveal timing do not depend on the GPU.

| Chrome viewport | Phase 1 | Phase 1.5 |
| --- | --- | --- |
| 1440 × 900 | [Before](../previews/before/1440.jpg) | [After](../previews/after/1440.jpg) |
| 768 × 1024 | [Before](../previews/before/768.jpg) | [After](../previews/after/768.jpg) |
| 390 × 960 | [Before](../previews/before/390.jpg) | [After](../previews/after/390.jpg) |

### Performance and verification

Vite production build sizes use decimal kB. Entry includes the runtime loaded by HTML. The sum includes optional chunks that a single session may never load.

| Metric | Phase 1 | Phase 1.5 |
| --- | ---: | ---: |
| Entry JS | 537.35 | 277.77 |
| Entry JS, gzip estimate | 183.64 | 89.16 |
| Largest JS chunk | 933.91 | 386.51 |
| All JS | 1471.26 | 1300.65 |
| All JS, gzip estimate | 430.59 | 372.67 |
| Lazy 3D JS, combined | 933.91 | 939.87 |
| CSS | 18.67 | 23.49 |
| Stadium and static ball images | 390.88 | 218.83 |

The HTML loads the entry and runtime. The preview component loads near the experience section or after 1.1 seconds. The secondary route module, GSAP reveals and miniature Framer Motion interactions load on demand. Vite separates Three.js core and renderer modules for caching. The combined 3D code grew slightly. Splitting keeps each file below the original warning threshold without raising it. WebGL-capable visits still download the 3D modules. Enable gzip or Brotli on the production host to benefit from compression.

The scene uses a 1024 × 512 procedural leather texture, instanced stitches with lower mobile geometry detail, a pixel ratio capped at 1.25, damped scroll motion and a WebP stadium. The static ball was rendered from the same model.

Production checks used strict TypeScript, ESLint and local Chrome. All eight routes were opened at each comparison size. Additional checks covered menu dismissal with Escape, predictions, sample answers, account links, the experience anchor, horizontal overflow from 320 to 1920px, WebGL disabled and reduced motion. The latter two modes requested no Three.js modules. Automated axe checks on the home page at all three sizes found no WCAG 2.0/2.1 A or AA violations in the rules tested. These checks do not establish full accessibility conformance or performance on physical mobile devices.
