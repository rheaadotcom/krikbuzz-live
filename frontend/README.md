# Krikbuzz Live

Every Ball. Every Moment. Live.

Phase 1.5 is a browser-only cricket match centre. The India vs Australia T20 chase, recent balls, fan comments and rankings are fictional examples. Nothing here connects to a live match feed.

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

- `src/App.tsx` contains the responsive navigation, page shell and lazy route boundary. `src/SecondaryPage.tsx` maps the secondary routes. The interface uses Tailwind CSS and custom CSS, Lucide icons, Framer Motion interactions and GSAP scroll reveals.
- `src/demo.ts` holds the simulated score and scripted answers. `src/Score.tsx`, `src/Experience.tsx` and `src/Previews.tsx` render the score, predictions, assistant and community examples.
- `src/scene/` contains the lazy-loaded Three.js scene using React Three Fiber and Drei. The stadium art lives in `public/scene/`. The scene pauses offscreen and in hidden tabs. Reduced motion, data saving, limited device resources and missing WebGL 2 select a static composition.

To check the fallback, enable reduced motion in browser emulation and reload the home page. Confirm that the ball and stadium remain visible with no WebGL canvas. Also try keyboard navigation, the mobile menu, direct visits to each route and resizing from 320px to desktop.

## Later phases

Live scoring, match-event visualization, AI inference and commentary, scoring picks, chat, rankings, authentication, reconnection and missed-ball recovery require future integrations. There is no server, database, WebSocket or authentication flow in this project. The starter supplied no API schema. The local example data describes the UI only and defines no network contract.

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
