<div align="center">
  <img src="./public/logo.svg" alt="TriqRadar Logo" width="56" height="56" />
  <h1>TriqRadar</h1>
  <p>
    <strong>Road Safety &amp; Radar Intelligence Platform for Morocco</strong><br />
    Inspect routes before driving with real OSRM geometry, 200-meter Haversine corridor scanning, Darija/French AI reporting, a Telegram community bot, and live voice Co-Pilot alerts.
  </p>
  <p>
    <a href="https://triq-radar.vercel.app"><strong>Live Web App</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://t.me/triqradar_ma_bot"><strong>Telegram Bot (@triqradar_ma_bot)</strong></a>
  </p>
</div>

---

## Key Features

- **True 3D WebGL Spatial Interface (`100dvh` MapLibre GL JS):** Hardware-accelerated 3D Obsidian Asphalt vector canvas powered by **OpenFreeMap** + **Mapzen Terrarium 3D terrain** (`hillshade` + `1.45x` elevation relief) + **height-extruded 3D buildings** at street zoom + horizon atmospheric sky/fog, physical obsidian glass panels (`backdrop-blur-xl`), Lucide vector telemetry (`strokeWidth={1.75}`), `tabular-nums` counters, zero UI emojis, `3D / 2D` camera toggle with rotating compass, bilingual **Français / دارجة** RTL support, collapsible desktop command panel, and draggable mobile bottom sheet.
- **Route X-Ray (`200m` Spatial Buffer) & Live Weather:** Computes real driving paths via OSRM (`/api/route`), scans every fixed speed camera, active live report, and hotspot within a 200-meter corridor along the polyline (`src/lib/geo.ts`), estimates ADM autoroute tolls (`src/lib/moroccoTolls.ts`), and checks live corridor fog, heavy rain, and crosswinds via keyless Open-Meteo (`/api/weather`).
- **Live Intelligence Feeds (OSM + Optional Lufop + Experimental Waze):** Fetches live OpenStreetMap speed cameras (`node["highway"="speed_camera"]` & `relation["enforcement"="maxspeed"]`), optionally merges server-side Lufop cameras (`LUFOP_API_KEY`, deduplicated within `500m`), supports an optional toggleable Waze GeoRSS feed (`/api/feeds/waze` with graceful non-blocking fallback), and clusters historical reports into an empirical ambush heatmap (`/api/ambush`).
- **Darija & French AI Parser (`gemini-3.5-flash-lite` + Deterministic Fallback):** Parses natural Moroccan Darija, Arabic script, and French (e.g., `"kayn radar f dakhla d selouane"` or `"mabin tazaghine w hoceima"`) via `/api/parse-report` with Web Speech API voice input, OSRM corridor midpoint estimation, and low-confidence protection against unrecognizable queries.
- **Telegram Community Bot (`/api/telegram/webhook`):** Supports live alert submission (via Darija/French text or native Telegram Location pins with Inline Keyboard type selection) as well as **non-mutating `/check` road queries** (e.g. `/check tazaghine hoceima`, `"wach kayn chi radar f selouane?"`, `"واش كاين شي براج ف الدخلة د سلوان؟"`).
- **Driver Co-Pilot Audio & 3D Chase-Cam Mode (`src/lib/copilot.ts`):** Transitions smoothly into a 60fps cockpit chase camera (`pitch: 66°`, live heading bearing, 520m radar range cone) with real-time GPS (`watchPosition`) and Screen Wake Lock tracking, ±65° forward-cone filtering, two-stage proximity warnings (`500m` + `150m`), overspeed + Code 52-05 fine estimation, synthesized Web Audio chimes + `speechSynthesis` (`FR` / `دارجة`), and **Simulate Drive** (`1x / 5x / 15x`).
- **Resilient Storage & Sync:** Uses Supabase PostgreSQL (`supabase/schema.sql`) when configured, with automatic fallback to local JSON (`data/reports.json`) or `/tmp/triq-radar/reports.json` on Vercel serverless (`VERCEL=1`), plus 20s visibility-aware polling and optional Supabase Realtime.

---

## Data Transparency

TriqRadar separates data sources clearly so drivers know what is verified live vs. indicative:

1. **Live Community Reports (`45 min` TTL):** Submitted directly by web users or via `@triqradar_ma_bot` (`via Telegram` tag). Confirmed by drivers (`+15 min`) or auto-expired after `goneVotes >= 3` or TTL expiration. `Direct` (Live Only) mode strictly excludes seeded demo items.
2. **Fixed Speed Cameras (`osm_verified`, `lufop_verified`, `community_estimate`):** Fetched from OpenStreetMap Overpass (`node["highway"="speed_camera"]` & `relation["enforcement"="maxspeed"]` across Morocco with 24h caching), optionally enriched server-side via Lufop (`LUFOP_API_KEY`), and merged with deduplicated indicative reference markers (`src/data/moroccoFixedRadars.ts`).
3. **Empirical & Community Ambush Heatmap (`/api/ambush`):** Blends recent `mobile_radar` / `checkpoint` report clusters from the repository (`historical_telemetry` with sample counts) with baseline community-estimated corridors (`src/data/moroccoAmbushZones.ts`, tagged `community_estimate`).
4. **Route Weather & Optional Waze Layer:** Weather pills come directly from Open-Meteo current conditions sampled along the route; experimental Waze alerts (`/api/feeds/waze`) render strictly read-only (`via Waze`) when toggled on and degrade gracefully without errors if blocked externally.

---

## Tech Stack & Architecture

- **Framework:** Next.js 16 (App Router), React 19, TypeScript (`strict: true`), Tailwind CSS v4
- **Mapping & Geo:** MapLibre GL JS 3D WebGL (`maplibre-gl` + `public/maplibre-gl-worker.js`), OpenFreeMap 3D Vector Tiles + `buildings-3d` fill-extrusion (`Obsidian Asphalt` & `Clair`), AWS Mapzen Terrarium DEM (`raster-dem` 3D terrain & hillshade), Esri World Imagery (`Satellite`), Nominatim Geocoding, OSRM Routing, Open-Meteo Route Weather, custom Haversine & spatial math (`src/lib/geo.ts`, `src/lib/mapGeometry.ts`, `src/lib/mapStyle.ts`)
- **AI & Messaging:** Google Gemini (`gemini-3.5-flash-lite` text + audio) + deterministic regex/lexicon fallback (`src/lib/darijaParser.ts`), Telegram Bot API webhook (`src/lib/telegram.ts`)
- **Database & Hosting:** Supabase PostgreSQL + RLS (`supabase/schema.sql`), Vercel Serverless Functions
- **Testing:** Vitest (`tests/geo.test.ts`, `tests/darijaParser.test.ts`, `tests/copilot.test.ts`, `tests/telegram.test.ts`, `tests/radars.test.ts`, `tests/phase1.test.ts`, `tests/phase2.test.ts`, `tests/map3d.test.ts`)

```text
public/
├── logo.svg                              # Standalone monochrome + signal-red vector brand mark
└── maplibre-gl-worker.js                 # Self-contained MapLibre WebGL worker bundle
src/
├── app/
│   ├── api/
│   │   ├── geocode/route.ts              # Nominatim + Morocco local place lookup
│   │   ├── route/route.ts                # OSRM routing proxy + alternatives
│   │   ├── radars/fixed/route.ts         # Overpass + optional Lufop + 24h cache + fallback
│   │   ├── weather/route.ts              # Open-Meteo route hazard sampler (10m cache)
│   │   ├── ambush/route.ts               # Empirical + curated ambush heatmap feed (5m cache)
│   │   ├── feeds/waze/route.ts           # Optional Waze GeoRSS proxy (3m cache + 200 fallback)
│   │   ├── reports/route.ts              # Active reports CRUD + Demo/Live mode
│   │   ├── reports/[id]/vote/route.ts    # Confirm (+15m) / Gone (3x auto-expire)
│   │   ├── parse-report/route.ts         # Gemini 3.5 Flash Lite + Darija parser
│   │   ├── parse-voice/route.ts          # Gemini 3.5 Flash Lite audio report parser
│   │   └── telegram/
│   │       ├── webhook/route.ts          # Telegram updates, /check queries, location pins
│   │       └── setup/route.ts            # Protected webhook registration helper
│   └── page.tsx
├── components/
│   ├── TriqRadarApp.tsx                  # Full-bleed 100dvh orchestrator & sync shell
│   ├── TacticalMap.tsx                   # MapLibre 3D terrain/buildings, routes, chase-cam & popups
│   ├── RouteXRayPanel.tsx                # Collapsible desktop sidebar & mobile bottom sheet
│   ├── FloatingMapControls.tsx           # Map-edge layers popover, Co-Pilot toggle, language & zoom
│   ├── DarijaQuickReportBox.tsx          # Darija/French AI quick report & voice input
│   ├── LiveAlertsList.tsx                # Active reports feed with countdowns & community voting
│   ├── CoPilotHud.tsx                    # Driving speedometer, limit sign & proximity banner
│   ├── ReportComposerModal.tsx           # Map tap / GPS report submission dialog
│   └── InfoModal.tsx                     # Data sources & legal safety notice modal
├── data/                                 # Curated places, fixed radars, ambush estimates, demo seeds
├── hooks/useCoPilot.ts                   # GPS watchPosition, Wake Lock, route simulator
└── lib/
    ├── geo.ts                            # Haversine + 200m polyline buffer + risk scoring
    ├── copilot.ts & copilotAudio.ts      # Bearing cone alerts & Web Audio/Speech synthesis
    ├── darijaParser.ts                   # Deterministic Darija/Arabic/French NLP + corridor check
    ├── telegram.ts                       # Bot command, /check query & callback handlers
    └── repositories/                     # ReportsRepository (Supabase + Resilient JSON/tmp)
```

---

## Local Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). All core features (Route X-Ray, Co-Pilot, OSM mapping, local report persistence, and Darija parsing) work out of the box with empty `.env.local` values.

### Verification Commands

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

---

## API Endpoints Reference

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/geocode?q=...` | `GET` | Morocco autocomplete via local lexicon + Nominatim (`countrycodes=ma`) |
| `/api/route?fromLat=...&fromLng=...&toLat=...&toLng=...` | `GET` | OSRM driving route + alternative corridors |
| `/api/radars/fixed` | `GET` | Overpass `speed_camera` + optional `LUFOP_API_KEY` (24h cached) + indicative dataset fallback |
| `/api/weather?points=...` | `GET` | Open-Meteo route weather hazard check (fog, heavy rain, crosswind; 10m cache) |
| `/api/ambush` | `GET` | Historical report cluster telemetry blended with curated ambush estimates (5m cache) |
| `/api/feeds/waze` | `GET` | Optional Waze GeoRSS feed (3m cache; always returns HTTP 200 with graceful fallback) |
| `/api/reports?mode=demo\|live` | `GET` / `POST` | List active reports (`45m` TTL) or create a new alert |
| `/api/reports/[id]/vote` | `POST` | Vote `confirm` (`+15 min`) or `gone` (`>= 3` auto-expires) |
| `/api/parse-report` | `POST` | Parse Darija/French text (`gemini-3.5-flash-lite` + fallback) & geocode |
| `/api/parse-voice` | `POST` | Transcribe & parse Darija/French audio notes via `gemini-3.5-flash-lite` |
| `/api/telegram/webhook` | `GET` / `POST` | Telegram Bot webhook (`x-telegram-bot-api-secret-token` verified) |
| `/api/telegram/setup` | `POST` | Registers webhook URL & secret via Telegram `setWebhook` |

---

## Production Setup (Supabase + Vercel + Telegram)

1. **Supabase:** Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor to create `public.reports`, indexes, RLS policy, and Realtime publication.
2. **Vercel:** Configure environment variables from [`.env.example`](.env.example) in Vercel Project Settings (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_APP_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GEMINI_API_KEY`, plus optional server-only `LUFOP_API_KEY` and public `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. **Telegram Webhook:** Run `npm run telegram:webhook` (or [`scripts/set-telegram-webhook.mjs`](scripts/set-telegram-webhook.mjs)) to bind `https://<your-domain>/api/telegram/webhook`.

---

## Disclaimer

TriqRadar is a community road-safety and speed-limit awareness tool intended to promote cautious driving and respect for Morocco's Code de la Route.
