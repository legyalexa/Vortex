# Vortex

**Real-time chat, voice channels, live multi-user screen sharing, and communities — with zero microtransactions.**

Vortex is a full-stack communication app built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Express**, **Firebase (Auth + Firestore)**, **WebRTC**, and **Electron**. It runs both in the browser and as a standalone Windows desktop app.

---

## Features

### Messaging & Communities
- **Username & Password Accounts** — Persistent accounts backed by Firebase Authentication and Cloud Firestore.
- **Servers & Channels** — Text, voice, announcement, and forum channels organized into reorderable, collapsible categories.
- **Roles & Permissions** — Custom roles, badges, member lists, kicks/bans, and owner-controlled server settings.
- **6-Digit Invite Codes & Opt-In Discover** — Join servers via 6-digit invite codes or browse servers whose owners enable **Show in Discover** under **Server Settings → Overview**.
- **Direct Messages & Group DMs** — Real-time 1-on-1 and group chats, friend requests, blocking, custom statuses, and private user notes.
- **Rich Chat** — Markdown formatting, replies, edits, pins, reactions, polls, forum tags, link previews, quick switcher (`Ctrl/Cmd + K`), and inline audio/video previews (`mp3`, `mp4`, etc.) with lightbox viewing.
- **Live GIF Search (KLIPY)** — Trending and searchable GIFs powered by the [KLIPY API](https://klipy.com/) through a server-side proxy so every account shares one API key.

### Voice, Video & Screen Sharing
- **Multi-Party WebRTC Mesh** — Peer-to-peer audio for 1-on-1 DM calls, group DM calls, and server voice channels using Firestore signaling (`callSignals` and `voiceSignals`).
- **Live Multi-User Screen Sharing** — Share your screen (with optional system audio) to everyone in a voice channel, including late joiners. Includes a multi-stream switcher, **LIVE** badges in both the voice stage and channel sidebar, live resolution/FPS readout, independent stream audio mute/unmute, Picture-in-Picture, and fullscreen mode.
- **Native Desktop Screen Picker** — Electron uses `desktopCapturer` so desktop users can pick any display or window with zero browser iframe restrictions.
- **Real Audio Device Discovery** — Enumerates real hardware microphones and speakers with live plug/unplug detection, microphone test, and speaker test sound (`setSinkId` + `deviceId` constraints).
- **Soundboard & Voice SFX** — Shared per-channel soundboard plus voice join/leave, mute/unmute, and stream start/stop sound effects, with a personal soundboard mute toggle.

### Customization & Appearance
- **Themes** — `dark`, `midnight`, `ash`, and `light` themes with adjustable message density (`cozy` / `compact`) and font scaling.
- **Profiles** — Custom avatars, banners (color, gradient, or image), bios, and custom statuses.
- **Per-Server Notifications** — Choose `All Messages`, `Only @mentions`, or `Nothing (Muted)` per server.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Motion |
| Backend | Node.js, Express 4, TSX |
| Auth & Database | Firebase Authentication, Cloud Firestore, Firestore Security Rules |
| Real-Time Media | WebRTC (`RTCPeerConnection`), Web Audio API, `getDisplayMedia` / Electron `desktopCapturer` |
| Desktop App | Electron, `electron-builder` (portable Windows x64 `.exe`) |
| GIF Integration | KLIPY API via server-side Express / Electron proxy |

---

## Project Structure

```text
.
├── electron/
│   ├── main.cjs             # Electron main process, screen picker IPC & /api/klipy proxy
│   └── preload.cjs          # Secure contextBridge bindings
├── public/assets/           # Static media and voice sound effects
├── src/
│   ├── components/          # UI views & modals (VoiceStage, ChatStage, UserSettingsModal, etc.)
│   ├── services/            # Firestore listeners, auth, and CRUD operations
│   ├── types/               # Shared TypeScript interfaces
│   ├── utils/               # WebRTC mesh manager, audio engine, device discovery, markdown
│   ├── App.tsx              # Application state & layout shell
│   └── firebase.ts          # Firebase client initialization
├── firestore.rules          # Cloud Firestore security rules
├── server.ts                # Express server (media uploads, KLIPY proxy, desktop downloads)
├── vite.config.ts           # Vite configuration
└── package.json             # Scripts & electron-builder config
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (or Bun)
- A **Firebase project** with **Cloud Firestore** and **Email/Password** authentication enabled
- *(Optional)* A **KLIPY API key** from [partner.klipy.com](https://partner.klipy.com/api-keys) for GIF search

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```env
# Optional: URL where Vortex is hosted (used by server/desktop integrations)
APP_URL="http://localhost:3000"

# Required for live GIF search & trending via https://klipy.com/
KLIPY_API_KEY="YOUR_KLIPY_API_KEY"
```

> **Security note:** Never commit `.env`, `.env.local`, or private API keys to your repository. KLIPY requests are proxied server-side through `/api/klipy/*`.

### 3. Configure Firebase

1. Place your Firebase app config in `firebase-applet-config.json`.
2. In the **Firebase Console**, enable **Email/Password** under **Authentication → Sign-in method** (required for Vortex's username & password login).
3. Deploy the Firestore security rules (`firestore.rules`) to your project.

### 4. Run in Development

```bash
npm run dev
```

This starts the Express server with Vite middleware on `http://localhost:3000`.

### 5. Type-Check & Production Build

```bash
# Type-check with TypeScript
npm run lint

# Build the frontend bundle to dist/
npm run build

# Start the production server
npm start
```

---

## Building the Windows Desktop App

Build the portable Windows x64 executable with:

```bash
npm run electron:build
```

- Outputs `Vortex-Windows-x64.exe` to `/tmp/vortex-release` (configured in `package.json`).
- **Screen sharing** works natively inside Electron with the built-in display & window picker.
- **KLIPY GIFs in Electron:** Set `VORTEX_API_ORIGIN` to your hosted Vortex web URL (so desktop clients share the server's `KLIPY_API_KEY`), or set `KLIPY_API_KEY` locally in the environment.

---

## Server API Routes

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/api/media/upload` | Upload image, audio, video, or file attachments |
| `GET` | `/api/media/:filename` | Stream/serve uploaded media with preview support |
| `GET` | `/api/klipy/gifs` | Proxy trending and search GIF queries to KLIPY |
| `GET` | `/api/klipy/categories` | Proxy GIF categories from KLIPY |
| `POST` | `/api/klipy/share/:slug` | Record a GIF share event with KLIPY |
| `GET` | `/api/desktop-build` | Inspect available Windows desktop bundle metadata |
| `GET` | `/api/desktop-build/chunk` | Stream the desktop bundle in chunks |
| `GET` | `/downloads/Vortex-Windows-x64.zip` | Download the packaged Windows ZIP bundle |
| `GET` | `/downloads/Vortex-Windows-x64.exe` | Download the standalone Windows executable |

---

## Troubleshooting

- **"Username & password sign-in is not enabled yet"** — Open the Firebase Console and enable **Email/Password** under **Authentication → Sign-in method**.
- **"Screen share permission was cancelled or blocked by this frame"** — Browsers block `getDisplayMedia` inside embedded iframes. Open Vortex in its own browser tab or use the Electron desktop app.
- **Microphone not detected or denied** — Check OS/browser microphone permissions, pick the right input device in **User Settings → Voice & Video**, and click **Retry Mic** in the voice stage.
- **GIF picker is empty** — Make sure `KLIPY_API_KEY` is configured on the server (or `VORTEX_API_ORIGIN` is set when running Electron standalone).

---

## License

This project is marked `private` in `package.json`. Update this section with your preferred license before publishing publicly.
