# Deploying YuzuCode on Render (Free Plan)

## Architecture Notes
- **Browser-side storage**: All projects, source files, layouts, widget settings, test cases, and execution history are stored locally in the user's browser via IndexedDB. Nothing depends on Render's ephemeral local filesystem.
- **Server-side Judge0 CE proxy**: The Express server (`server.ts`) serves the built Vite frontend and proxies `/api/judge0/*` requests to Judge0 CE so API keys are never exposed to the client.

## Environment Variables
Configure these in the Render Dashboard (**Environment** tab):
- `NODE_ENV`: `production`
- `JUDGE0_API_URL`: `https://ce.judge0.com` (or your RapidAPI / self-hosted Judge0 CE URL, e.g. `https://judge0-ce.p.rapidapi.com`)
- `JUDGE0_API_KEY`: Your Judge0 auth token or RapidAPI key (optional if using public `ce.judge0.com`, required for RapidAPI or private instances)
- `JUDGE0_RAPIDAPI_HOST`: Set to `judge0-ce.p.rapidapi.com` only if using RapidAPI

## Build & Start Commands
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`

## Render Free Tier Considerations
- Free Render web services sleep after 15 minutes of inactivity; the first request after sleep may take 30–50 seconds.
- Execution timeouts are bounded on the backend (max 10s CPU time, 512MB memory, 20s upstream HTTP timeout) to keep requests responsive.
