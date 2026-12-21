# Krikbuzz Live

Every Ball. Every Moment. Live.

Phase 1 is a browser-only cricket match centre. The India vs Australia T20 chase, recent balls, fan comments and rankings are fictional examples. Nothing here connects to a live match feed.

## Run locally

Use Node.js 22.23.2 (the tested version) and npm. From the repository root run

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. No API keys, environment variables or backend services are required. Fonts and artwork are served locally.

## Build and check

Run these commands in the frontend directory.

```sh
npm run lint
npm run build
npm run preview
```

The build checks strict TypeScript and writes a static site to `dist/`. When deploying at the domain root, serve existing assets normally and rewrite remaining page requests to `index.html` so React Router handles direct visits.

## Explore the demo

| Route | What to try |
| --- | --- |
| / | Explore the stadium, match preview, planned features and walkthrough. |
| /matches | Open the simulated fixture. |
| /match/demo | Review the chase, make a prediction and ask a sample question. |
| /predictions | Select or change a run range. The pick resets when leaving the page. |
| /leaderboard | Inspect the sample rankings and fan comments. |
| /ask | Choose a question to reveal a prewritten answer. |
| /login and /signup | Read the account preview and continue without signing in. |

## Implementation

- `src/App.tsx` contains the responsive navigation, route definitions and page shell. The interface uses Tailwind CSS and custom CSS, Lucide icons, Framer Motion interactions and GSAP scroll reveals.
- `src/demo.ts` holds the simulated score and scripted answers. `src/Score.tsx` and `src/Experience.tsx` render the score, predictions, assistant and community examples.
- `src/scene/` contains the lazy-loaded Three.js scene using React Three Fiber and Drei. The stadium art lives in `public/scene/`. The scene pauses offscreen and in hidden tabs. Reduced motion, data saving, limited device resources and missing WebGL 2 select a static composition.

To check the fallback, enable reduced motion in browser emulation and reload the home page. Confirm that the ball and stadium remain visible with no WebGL canvas. Also try keyboard navigation, the mobile menu, direct visits to each route and resizing from 320px to desktop.

## Later phases

Live scoring, match-event visualization, AI inference and commentary, scoring picks, chat, rankings, authentication, reconnection and missed-ball recovery require future integrations. There is no server, database, WebSocket or authentication flow in this project. The starter supplied no API schema. The local example data describes the UI only and defines no network contract.

## Reference screenshots

The [desktop](../previews/1440.jpg), [tablet](../previews/768.jpg) and [phone](../previews/390.jpg) screenshots show the reduced-motion composition in Chrome. The generated stadium image is projected onto curved grandstand and outfield geometry in the animated version. The static ball is a render of the same procedural leather and seam model.
