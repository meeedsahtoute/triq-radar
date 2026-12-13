# TriqRadar — Tactical Road Safety & Radar Intelligence (Morocco)

TriqRadar is a dark-mode, full-stack Next.js (App Router) + TypeScript + Tailwind CSS road-safety intelligence platform built for Moroccan drivers. It allows inspecting any itinerary across Morocco from home before driving using open APIs, real spatial buffering, crowdsourced live alerts, historical hotspot analytics, Co-Pilot audio warnings, and Darija/French + Telegram bot reporting.

> **Zero-Config Local Mode:** TriqRadar runs 100% out of the box with ZERO paid API keys or external database setup using free open geospatial services (OpenStreetMap Nominatim, Overpass API, OSM Tiles, Esri Satellite, OSRM Public Routing) paired with curated Moroccan fallbacks and local JSON persistence (auto-switching to `/tmp/triq-radar` on Vercel read-only filesystems).

---

## Core Features

### 1. Route X-Ray (`200m` Spatial Buffer Engine)
- **Morocco Autocomplete & Presets:** Debounced (`400ms`) Nominatim geocoding (`countrycodes=ma`) via `/api/geocode` plus instant local city suggestions and one-click presets (`Nador → Oujda`, `Driouch → Nador`, `Nador → Al Hoceima`, `Casablanca → Rabat`, `Tangier → Tetouan`).
- **OSRM Real Road Geometry:** Fetches primary and alternative routes via `/api/route` with automatic polyline rendering and graceful fallback estimation.
- **Exact Haversine & Segment Projection (`src/lib/geo.ts`):** Scans fixed radars, active community reports, and historical ambush hotspots within a **200-meter corridor** along the polyline, computes exact **kilometer markers (`KM X.X`)**, sorts hazards in driving order, and calculates a **Route Risk Score (0–100)** (`CLEAR`, `CAUTION — USUAL HOTSPOTS`, `HIGH ALERT — LIVE REPORTS`).
- **Interactive Kilometer Timeline:** Clicking any hazard smoothly flies the map to the coordinate and opens its live popup.

### 2. Fixed Speed Cameras (Overpass + 66-Camera Curated Fallback)
- `/api/radars/fixed` queries OpenStreetMap Overpass (`node["highway"="speed_camera"]` in Morocco's bounding box `27.6,-13.2,35.95,-0.99`) with a 24-hour memory + disk cache (`data/fixed-radars-cache.json`, or `/tmp/triq-radar/fixed-radars-cache.json` on Vercel).
- Automatically merges and deduplicates with `src/data/moroccoFixedRadars.ts` (66 realistic cameras across Oriental Nador/Selouane/Driouch/Al Hoceima/Berkane/Oujda/Taourirt and major national highways A1/A2/A3/A5/A7/N2/N16).

### 3. Live Crowdsourced Reports, TTL, Realtime & Telegram Bot
- **Web Reporting:** Tap **"Report Alert"** -> click anywhere on the map (or use GPS) to drop `mobile_radar`, `checkpoint`, `traffic`, or `hazard` alerts with a **45-minute TTL**, `+15 min` extension on **Still there 👍**, and auto-expiration at `goneVotes >= 3`.
- **Telegram Bot Webhook (`/api/telegram/webhook`):** Submit alerts via natural Darija/French text (`"/report kayn radar f dakhla d selouane"`), native Telegram Location pins (with Inline Keyboard type switcher), `/status`, and `/help`. Reports submitted from Telegram show a **`via Telegram`** badge and direct `/?lat=...&lng=...` map links.
- **Multi-Device Sync:** Polls `/api/reports` every `20s` when visible, or subscribes to **Supabase Realtime** when public Supabase keys are configured.

### 4. Historical Ambush Heatmap ("الكماين المعتادة")
- Toggleable glowing heat zones with a **Time-of-Day Filter** (`All Day`, `Morning 07h–12h`, `Afternoon 12h–18h`, `Night 18h–02h`) dynamically recalculating hotspot probability percentages and Route X-Ray caution scoring.

### 5. AI Darija / French Quick-Report Parser ("بلّغ بالدارجة")
- Type or dictate (Web Speech API) natural Moroccan Darija or French such as:
  - `"kayn radar mtehrrek f dakhla d selouane jiha rond-point"`
  - `"barrage police f triq oujda qbel berkane"`
- `/api/parse-report` extracts `{ type, locationQuery, speedLimit?, note, confidence }` using Gemini if `GEMINI_API_KEY` is configured, or falls back seamlessly to `src/lib/darijaParser.ts`.

### 6. Co-Pilot Audio Alert Mode ("وضع السياقة الصوتي")
- **Spatial Proximity & Forward Cone (`src/lib/copilot.ts`):** Evaluates distance and travel bearing against fixed cameras, live alerts, and optional ambush zones with two-stage warnings (`500m` early + `150m` imminent), overspeed detection, and anti-spam cooldowns.
- **Zero-Dependency Audio (`src/lib/copilotAudio.ts`):** Synthesizes Web Audio API chimes + bilingual `speechSynthesis` voice warnings (`FR` & `دارجة`), unlocking safely on user gesture for iOS Safari & mobile browsers.
- **Live GPS + Wake Lock + Simulate Drive (`src/hooks/useCoPilot.ts`):** Tracks real GPS via `watchPosition`, holds Screen Wake Lock while driving, or lets you simulate any loaded Route X-Ray at `1x / 5x / 15x` right from home.

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Verification Commands

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

---

## Production Deployment (Vercel + Supabase + Telegram Bot)

TriqRadar runs locally with zero configuration, and unlocks cloud Postgres persistence, multi-device Realtime, and Telegram bot ingestion when deployed to Vercel.

### Step 1: Set Up Supabase PostgreSQL
1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and paste & run the entire contents of [`supabase/schema.sql`](supabase/schema.sql).
   - This creates the `public.reports` table, indexes on `expires_at` and `(lat, lng)`, Row Level Security policies, and enables Supabase Realtime.
3. From **Project Settings → API**, copy:
   - `SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_URL` (Project URL)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`anon` public key)
   - `SUPABASE_SERVICE_ROLE_KEY` (`service_role` secret — keep server-only!)

### Step 2: Deploy to Vercel
1. Push your repository to GitHub/GitLab/Bitbucket and import it in [vercel.com](https://vercel.com).
2. Add the Environment Variables in **Project Settings → Environment Variables** (see [`.env.example`](.env.example)):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (e.g. `https://triq-radar.vercel.app`)
   - `GEMINI_API_KEY` *(optional, improves freeform Darija/French parsing)*
   - `TELEGRAM_BOT_TOKEN` & `TELEGRAM_WEBHOOK_SECRET` *(added in Step 3)*
3. Deploy! Even if Supabase env vars are omitted, Vercel deployments automatically write temporary fallback caches to `/tmp/triq-radar` (`VERCEL=1` safe).

### Step 3: Create & Connect Your Telegram Bot
1. Message `@BotFather` on Telegram and run `/newbot`, then copy your bot token (`TELEGRAM_BOT_TOKEN`).
2. Generate a random webhook secret string (e.g. `openssl rand -hex 24`) as `TELEGRAM_WEBHOOK_SECRET` and add both to Vercel env vars (then redeploy).
3. Register the webhook with Telegram using either the CLI script or HTTP endpoint:
   ```bash
   # Put TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, and NEXT_PUBLIC_APP_URL in .env.local
   npm run telegram:webhook
   ```
   Or invoke `POST https://<your-domain>/api/telegram/setup` with header `x-telegram-bot-api-secret-token: <TELEGRAM_WEBHOOK_SECRET>`.
4. Test in Telegram by sending `/start`, a Darija message like `/report kayn radar f dakhla d selouane`, or dropping a native 📍 Location pin!

---

## Disclaimer
TriqRadar is a community road-safety and speed-limit awareness tool designed to promote cautious driving and adherence to Morocco's Code de la Route.
