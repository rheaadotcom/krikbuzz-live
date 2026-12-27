# 🏏 Krikbuzz Live

### Every Ball. Every Moment. Live.

An AI-powered, real-time cricket match centre that brings live scores, interactive match visualizations, intelligent commentary, predictions and fan engagement together in one platform.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Visit_Website-C5F82A?style=for-the-badge&logo=vercel&logoColor=black)](https://krikbuzz-live-tau-livid.vercel.app/)
[![Backend](https://img.shields.io/badge/Backend-Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://krikbuzz-live-api-ugy6.onrender.com/api/health)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)

---

## 🚀 Live Demo

**[Experience Krikbuzz Live](https://krikbuzz-live-tau-livid.vercel.app/)**

Open the website and click **Enter Live Match** to experience the real-time cricket simulation.

> The application uses a server-generated India vs Australia T20 simulation to demonstrate real-time match updates, AI capabilities and interactive fan engagement.

---

## 📖 About the Project

Krikbuzz Live is a full-stack cricket platform designed to make following a cricket match more interactive, intelligent and engaging.

Users can follow every delivery, explore match analytics, predict upcoming overs, compete on leaderboards, interact with other fans and ask AI-powered questions about the ongoing match.

The platform combines WebSockets, artificial intelligence, PostgreSQL and interactive 3D graphics to deliver a modern cricket experience.

---

## ✨ Key Features

### 📡 Real-Time Match Updates

- Live scoreboard with automatic updates
- Ball-by-ball commentary
- Current and required run rates
- Batting and bowling statistics
- Last six deliveries
- Automatic WebSocket reconnection
- Persistent match state

### 🎮 Interactive Match Visualization

- Interactive 3D cricket pitch
- Simulated ball trajectories
- Delivery replay controls
- Alternative camera views
- 2D fallback for unsupported devices

### 🤖 AI-Powered Match Intelligence

- Google Gemini integration
- AI-enhanced cricket commentary
- Ask the Match conversational assistant
- Intelligent match insights
- AI-assisted chat moderation
- Rule-based fallback when AI is unavailable

### 🎯 Predictions and Leaderboard

- Predict runs in the upcoming over
- Earn virtual points for correct predictions
- Live match and global leaderboards
- Prediction accuracy and streak tracking
- Prediction history

### 💬 Community and Authentication

- User registration and login
- JWT-based authentication
- Real-time fan chat
- Chat moderation and reporting
- Personal performance statistics

### 📊 Match Analytics

- Detailed batting and bowling scorecards
- Interactive performance charts
- Innings-wise statistics
- Match progression analysis

---

## 🛠️ Technology Stack

| Category | Technologies |
|----------|-------------|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS, Custom CSS |
| Animation | Framer Motion, GSAP |
| 3D Graphics | Three.js, React Three Fiber |
| Data Visualization | Recharts |
| State Management | Zustand |
| Backend | Node.js, Express.js |
| Real-Time Communication | WebSockets |
| Database | Neon PostgreSQL |
| ORM | Prisma |
| Artificial Intelligence | Google Gemini API |
| Authentication | JWT, bcrypt |
| Security | Helmet, CORS, Rate Limiting |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| CI/CD | GitHub Actions |

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A["User"] --> B["React Frontend"]
    B <-->|REST API| C["Node.js and Express"]
    B <-->|Real-time Updates| D["WebSocket Server"]
    C --> E["Prisma ORM"]
    E --> F[("Neon PostgreSQL")]
    C <-->|AI Requests| G["Google Gemini"]
    H["Cricket Match Simulator"] --> E
    H -->|Committed Deliveries| D
    C --> D
```

The backend controls the match simulation and stores each delivery in PostgreSQL. WebSockets broadcast committed updates to connected users, while Gemini enhances commentary and provides match insights independently of the scoring engine.

---

## ⚙️ How It Works

1. The backend initializes a simulated T20 cricket match.
2. The simulation engine generates deliveries at a default interval of 1.8 seconds.
3. Each delivery updates the score, player statistics and match state.
4. Match events are persisted in PostgreSQL.
5. WebSockets broadcast updates to connected users.
6. Gemini enhances commentary and generates contextual insights.
7. Users participate through predictions, fan chat and AI conversations.
8. Once the match ends, the simulator automatically starts a new match.

---

## 📂 Project Structure

```text
krikbuzz-live/
├── .github/
│   └── workflows/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── centre/
│   │   ├── live/
│   │   ├── scene/
│   │   └── App.tsx
│   ├── test/
│   └── package.json
├── backend/
│   ├── prisma/
│   ├── src/
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── services/
│   │   └── realtime/
│   ├── test/
│   └── package.json
├── render.yaml
├── vercel.json
└── README.md
```

---

## 💻 Installation and Setup

### Prerequisites

- Node.js 22
- npm
- Git
- Neon PostgreSQL database
- Google Gemini API key (optional)

### 1. Clone the Repository

```bash
git clone https://github.com/rheaadotcom/krikbuzz-live.git
cd krikbuzz-live
```

### 2. Install Backend Dependencies

```bash
cd backend
npm ci
```

### 3. Configure Environment Variables

Create a `.env` file inside the `backend` directory using `.env.example`.

```env
PORT=4000

DATABASE_URL=your_neon_pooled_database_url
DIRECT_URL=your_neon_direct_database_url

JWT_SECRET=your_secure_random_secret
JWT_EXPIRES_IN=1d

CLIENT_ORIGIN=http://localhost:5173

AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
AI_ENABLED=true
AI_TIMEOUT_MS=10000

SIMULATION_INTERVAL_MS=1800
SIMULATION_RESTART_MS=15000

LOG_LEVEL=info
```

Use a randomly generated JWT secret of at least 32 characters. Both database URLs must point to the same Neon database and branch.

Set `AI_ENABLED=false` to run the application without a Gemini API key.

### 4. Initialize the Database

```bash
npm run db:generate
npm run db:deploy
npm run db:seed
```

### 5. Start the Backend

```bash
npm run dev
```

Backend health endpoint available at

http://localhost:4000/api/health

### 6. Start the Frontend

Open another terminal from the repository root.

```bash
cd frontend
npm ci
npm run dev
```

Open the application at

http://localhost:5173

Vite automatically proxies local API and WebSocket requests to the backend.

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Server health status |
| POST | `/api/auth/signup` | Register a user |
| POST | `/api/auth/login` | Authenticate a user |
| GET | `/api/matches` | Retrieve matches |
| GET | `/api/matches/demo` | Current match details |
| GET | `/api/matches/demo/scorecard` | Match scorecard |
| GET | `/api/matches/demo/commentary` | Ball-by-ball commentary |
| POST | `/api/matches/demo/predictions` | Submit a prediction |
| GET | `/api/matches/demo/leaderboard` | Match rankings |
| GET | `/api/leaderboard/global` | Global rankings |
| POST | `/api/matches/demo/chat` | Send a chat message |
| POST | `/api/matches/demo/ask` | Ask an AI question |
| GET | `/api/matches/demo/insights` | Match intelligence |

Protected endpoints require a valid JWT bearer token.

---

## 🧪 Testing

### Backend

```bash
cd backend
npm run lint
npm run build
npm test
```

### Frontend

```bash
cd frontend
npm run lint
npm run build
node --test
```

---

## ☁️ Deployment

| Service | Platform |
|---------|----------|
| Frontend | Vercel |
| Backend | Render |
| Database | Neon PostgreSQL |
| AI Services | Google Gemini |

### Frontend Environment Variables

```env
VITE_API_BASE_URL=https://krikbuzz-live-api-ugy6.onrender.com
VITE_SOCKET_URL=wss://krikbuzz-live-api-ugy6.onrender.com
```

### Backend Client Origin

```env
CLIENT_ORIGIN=https://krikbuzz-live-tau-livid.vercel.app
```

All database credentials, authentication secrets and AI API keys must remain on the backend.

---

## 🔐 Security

- Password hashing using bcrypt
- JWT authentication and token revocation
- API rate limiting
- CORS origin validation
- Helmet security headers
- Role-based access control
- Input validation
- Moderated fan chat
- Server-side secret management

---

## 🔮 Future Enhancements

- [ ] Real-world cricket data API integration
- [ ] Multiple simultaneous live matches
- [ ] AI-powered win probability analysis
- [ ] Advanced 3D player animations
- [ ] Multilingual AI commentary
- [ ] Private prediction leagues
- [ ] Player performance comparisons
- [ ] Progressive Web App support
- [ ] Push notifications

---

## 👨‍💻 Author

**Keshav Dixit**

[GitHub](https://github.com/rheaadotcom) | [Live Project](https://krikbuzz-live-tau-livid.vercel.app/)

---

## ⭐ Support

If you find this project interesting, consider giving it a star on GitHub.

---

**Krikbuzz Live — Every Ball. Every Moment. Live.**
