# Podside Studio MVP

Riverside-like full-stack MVP focused on one host + one guest.

## Folder structure

```text
app/
   create/
   join/
   room/[roomId]/
   recordings/
components/
   room/
   ui/
lib/
   hooks/
   upload/
server/
   src/
      db/
      routes/
      socket/
      storage/
      utils/
prisma/
   schema.prisma
```

## Tech stack

- Frontend: Next.js (App Router) + TypeScript + Tailwind
- Backend: Express + Socket.IO
- Database: SQLite + Prisma
- Realtime: WebRTC (browser peer connection) + Socket signaling
- Recording: MediaRecorder, local stream only
- Storage: Local filesystem by default, optional Cloudinary storage driver (S3-ready later)

## Implemented MVP behavior

- Host creates room and guest joins with code.
- Host and guest get local/remote live WebRTC preview.
- Host controls start/stop recording.
- The host's browser records one mixed video of host and guest.
- The host sees a live preview of exactly what is recorded, and can change it before or during recording:
  - Records in 1080p (default, about 2.7 GB per hour) or 720p. The server briefly needs twice that while it makes the final file, then removes the uploaded pieces.
  - A second camera on the host's computer. Its picture is mixed in; sound comes from the main microphone.
  - Layouts: side by side, framed, or speaker focus (switches to whoever is talking).
  - A name banner with a role or title for each person, and an episode title. Each can be hidden.
- Host and guest can choose a microphone, and see its sound level, before joining.
- Recordings are listed by episode title and can be deleted, along with their files.
- A copy of the recording can also be saved to the host's computer when recording stops (on by default).
- Recorder emits chunk uploads on configurable interval (`NEXT_PUBLIC_CHUNK_INTERVAL_MS`, default `4000`).
- Chunk metadata includes room/session/participant/track/sequence/timestamp.
- Upload queue retries with exponential backoff and persists queue records in IndexedDB.
- Offline handling pauses uploads and resumes automatically when online.
- On stop, uploads flush, track finalizes, raw participant file is generated, and session manifest is written.
- Recordings dashboard includes session list/detail, chunks, playback, and download links.

## Environment

Copy `.env.example` to `.env`:

```bash
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_SERVER_URL=http://localhost:4000
NEXT_PUBLIC_CHUNK_INTERVAL_MS=4000

PORT=4000
FRONTEND_ORIGIN=http://localhost:3000
DATABASE_URL="file:./dev.db"
RECORDINGS_DIR="server/recordings"
RECORDING_STORAGE_DRIVER=local

TRUST_PROXY_HOPS=0

# Cloudinary (set driver to cloudinary to enable)
CLOUDINARY_CLOUD_NAME=""
CLOUDINARY_API_KEY=""
CLOUDINARY_API_SECRET=""
CLOUDINARY_UPLOAD_FOLDER="podside-recordings"
```

## Host login

- **First time:** start the server, open **Create room** and log in with `admin` / `admin`. It only opens a setup screen, where you enter your email and choose a password (at least 12 characters). After that, `admin` / `admin` stops working.
- Setup is open for one hour after the server starts. Do it right after deploying, because until then anyone can claim the admin login. To reopen it, restart the server.
- The admin logs in to create rooms, record, and open recordings. Guests join by link and need no account. A login lasts 30 days.
- **Forgotten password, or to change the email or password:** run `npm run admin:reset`, restart the server, and set it up again. This logs everyone out and cancels existing file links. Recordings are kept.
- The admin login is stored in the database. If the host does not keep the database file between deployments, setup opens again.
- In local storage mode, each file link works for 12 hours, for anyone who has that link.
- In Cloudinary mode, files are public Cloudinary URLs: the login hides the list, but anyone with a file's URL can open it.
- Set `TRUST_PROXY_HOPS=1` when the server sits behind one hosting proxy, so failed logins are limited per visitor.

## Storage location

- Local mode (`RECORDING_STORAGE_DRIVER=local`, default): recordings are written under `server/recordings/{roomId}/{sessionId}/{participantId}/{trackType}`.
- Cloud mode (`RECORDING_STORAGE_DRIVER=cloudinary`): chunks, manifests, and final raw files are uploaded to Cloudinary as raw assets.

## Setup

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Frontend: `http://localhost:3000`
Backend: `http://localhost:4000`

## Scripts

- `npm run dev` — run Next.js + Express server concurrently
- `npm run build` — build frontend + backend
- `npm run start` — run production frontend + backend
- `npm run db:migrate` — Prisma migrations
- `npm run db:deploy` — apply migrations on a server
- `npm run admin:reset` — remove the admin login so it can be set up again
- `npm run db:generate` — Prisma client generation
- `npm run db:seed` — seed demo room data
- `npm run db:studio` — Prisma Studio

## API surface (MVP)

- `POST /api/auth/login`
- `POST /api/auth/setup`
- `POST /api/rooms`
- `GET /api/rooms/:roomId`
- `POST /api/sessions/start`
- `POST /api/sessions/:sessionId/complete`
- `DELETE /api/sessions/:sessionId`
- `GET /api/sessions`
- `GET /api/sessions/:sessionId`
- `POST /api/uploads/chunk`
- `POST /api/uploads/finalize`
- `GET /recordings/*` static recording and manifest files (local mode)

## Notes

- Everything except login, first-time setup, `GET /api/rooms/:roomId` and joining as guest needs a host login.
- This MVP intentionally avoids user accounts, timeline editing, live streaming, and AI features.
- Storage is adapter-friendly; local filesystem is default and Cloudinary is optional via env configuration.
- TODO markers are included in code for multi-track sync metadata, FFmpeg merged outputs, and resumable multipart cloud upload paths.
