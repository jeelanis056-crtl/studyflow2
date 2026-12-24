# Study AI

A React + TypeScript learning workspace with an animated landing page and working study flows: PDF text extraction, AI explanations/chat/quiz generation, a local study planner and focus timer, Firebase authentication, owner-scoped Firestore APIs, and real YouTube Data API search.

AI actions do not return canned answers. They call the configured Ollama, OpenAI-compatible, or Gemini provider and show a useful error when that service is unavailable. PDF text is extracted in the browser; scans need a separately configured OCR service and are reported clearly. Planner items, completed focus time, streak activity, XP, quiz count, and theme preference are kept in the current browser. No sample performance metrics are presented as real learner data.

## Requirements

- Node.js 20.19+ or 22.12+ (Vite 8 requirement)
- npm
- Ollama and a model for local AI, or a supported OpenAI-compatible hosted AI provider
- A Firebase project for account sign-in and private cloud data
- A YouTube Data API key for video search (optional)

## Start locally

1. Copy `frontend/.env.example` to `frontend/.env` and add Firebase web app values. Firebase Authentication email/password and Google providers must be enabled in the Firebase console.
2. Copy `backend/.env.example` to `backend/.env`. Add Firebase Admin credentials as `FIREBASE_SERVICE_ACCOUNT_JSON` (one-line JSON) or set `GOOGLE_APPLICATION_CREDENTIALS` and `FIREBASE_PROJECT_ID`.
3. Start an AI provider. For local Ollama, install Ollama and pull the configured model:

   ```powershell
   ollama pull qwen2.5:7b
   ```

   Alternatively set `AI_PROVIDER=openai` or `AI_PROVIDER=gemini`, then configure `AI_API_KEY` and `AI_MODEL` in `backend/.env`. The backend keeps provider credentials private.
4. Optional: set `YOUTUBE_API_KEY` in `backend/.env` to enable real lesson search.
5. In separate terminals from the project root:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open the Vite URL shown in the frontend terminal. The Vite development server proxies `/api` to `http://localhost:4000`.

### Local API preview without Firebase

For local experimentation only, set `ENABLE_DEMO_AUTH=true` in `backend/.env` and `VITE_DEMO_MODE=true` in `frontend/.env`. This uses a shared development identity and is **not safe for deployment**. Do not enable it in production. Firebase is required for real user accounts and private cloud persistence.

## Features and configuration

- **Brand and startup:** custom animated SVG brain/book mark and favicon, authentication initialization splash, responsive sign-in panel, and offline/reconnected status notices.
- **Authentication:** Firebase email/password, Google sign-in, reset email, session/local persistence choice, registration validation, and verification email. Cloud workspace routes require a signed-in Firebase user when Firebase is configured. Email verification is sent but is not yet enforced as a route restriction.
- **PDF tutor:** PDF.js extracts selectable text locally (first 30 pages, up to 20 MB), previews pages with navigation, and sends text only after a learner requests an AI action. It can generate a practice quiz from the uploaded text. Scanned PDFs need OCR, which is not included.
- **AI study buddy:** real server-side Ollama/OpenAI-compatible/Gemini calls, English/Telugu/Telugu-English/Hindi selection, browser speech input where supported, browser text-to-speech, copy response, typing state, and actionable provider errors. Speech recognition quality depends on the browser and OS language pack.
- **Quiz arena:** an authored calculus practice set and PDF-generated multiple-choice rounds, with answer explanations, celebration animation, and score count stored in this browser.
- **Planner:** local browser task list and manually configurable focus timer with an end-of-session buzzer. Optional camera alerts run only during an active focus session and process frames on-device; they buzz after 10 seconds without a detected face and estimate drowsiness from prolonged eye closure. Camera video is not saved or uploaded.
- **Video library:** actual YouTube search results only; requires YouTube Data API access.
- **Cloud APIs:** Firebase Admin token verification and user-scoped profile, planner, quiz-result, and chat-history endpoints. Deploy `firestore.rules` to apply client-side owner-only access. Admin SDK requests are additionally scoped to the verified user ID by the API.
- **Accessibility:** keyboard-accessible controls, visible focus, responsive layouts, and reduced-motion support.

The current app does not yet include AI response streaming, OCR, cloud PDF storage, the full set of quiz game modes, or a chat-history management UI. Planner and dashboard learning metrics currently use local browser storage rather than Firestore. These require additional provider/storage setup and implementation; the UI does not fabricate AI answers or YouTube links.

## Production notes

- Set `FRONTEND_ORIGIN` to the exact deployed frontend origins.
- Provide Firebase Admin credentials through the deployment platform's secret manager; never commit them.
- Set a conservative, supported, age-appropriate AI model and review its provider's data-retention and student-safety terms before enabling student use. Do not send sensitive student data to an unapproved provider.
- Use HTTPS, configure Firebase Auth authorized domains, deploy the Firestore rules, and restrict API credentials in the cloud console.
- The backend exposes `/api/health` for service checks. API routes other than health require a valid Firebase ID token, except for the explicitly opt-in local demo mode.

### Render deployment

The root `render.yaml` defines a free Node.js API service and a free static frontend service from the `main` branch. Render builds each service from its own directory, serves SPA routes through `index.html`, and supplies the frontend API URL from the API service's external URL. The API binds to Render's `PORT` on `0.0.0.0`.

During the initial Blueprint setup, provide the prompted AI, YouTube, Firebase Admin, and Firebase web configuration values directly in Render's environment settings. Do not commit secret values. `VITE_FIREBASE_*` values are included in the public frontend build; Firebase web API keys are client identifiers, not server secrets, and should be restricted in Google Cloud. Firebase Admin credentials are required for authenticated cloud API features. Render's free web service may spin down after 15 minutes without traffic; the first request after idle can take about a minute.

## Project layout

```text
frontend/    React, Vite, TypeScript, Motion, Firebase client
backend/     Express REST API, validation, Firebase Admin, AI and video adapters
firestore.rules
```

## Commands

```powershell
cd frontend; npm run build
cd backend; npm run build
```
