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

- **Map-First Spatial UI (`100dvh`):** Full-bleed Leaflet map canvas in a restrained obsidian/graphite surface system with Lucide vector telemetry (`strokeWidth={1.75}`), `tabular-nums` counters, zero UI emojis, bilingual **Français / دارجة** RTL support, a collapsible floating command panel on desktop (`Itinéraire` / `Direct` / `Signaler`), and a touch-draggable bottom sheet on mobile.
- **Route X-Ray (`200m` Spatial Buffer):** Computes real driving paths via OSRM (`/api/route`) and scans every fixed speed camera, active live report, and historical hotspot within a 200-meter corridor along the polyline (`src/lib/geo.ts`), ordered by kilometer marker (`KM X.X`) with a `0–100` vigilance score (`CLEAR`, `CAUTION`, `HIGH ALERT`).
- **Darija & French AI Parser (`gemini-3.5-flash-lite` + Deterministic Fallback):** Parses natural Moroccan Darija, Arabic script, and French (e.g., `"kayn radar f dakhla d selouane"` or `"mabin tazaghine w hoceima"`) via `/api/parse-report` with Web Speech API voice input, OSRM corridor midpoint estimation, and low-confidence protection against unrecognizable queries.
- **Telegram Community Bot (`/api/telegram/webhook`):** Supports live alert submission (via Darija/French text or native Telegram Location pins with Inline Keyboard type selection) as well as **non-mutating `/check` road queries** (e.g. `/check tazaghine hoceima`, `"wach kayn chi radar f selouane?"`, `"واش كاين شي براج ف الدخلة د سلوان؟"`).
- **Driver Co-Pilot Audio Mode (`src/lib/copilot.ts`):** Real-time GPS (`watchPosition`) and Screen Wake Lock tracking with ±65° forward-cone filtering, two-stage proximity warnings (`500m` early + `150m` imminent), overspeed alerts, synthesized Web Audio chimes + `speechSynthesis` (`FR` / `دارجة`), and an interactive **Simulate Drive** mode (`1x / 5x / 15x`) along any loaded route.
- **Resilient Storage & Sync:** Uses Supabase PostgreSQL (`supabase/schema.sql`) when configured, with automatic fallback to local JSON (`data/reports.json`) or `/tmp/triq-radar/reports.json` on Vercel serverless (`VERCEL=1`), plus 20s visibility-aware polling and optional Supabase Realtime.

---

## Data Transparency

TriqRadar separates data sources clearly so drivers know what is verified live vs. indicative:

1. **Live Community Reports (`45 min` TTL):** Submitted directly by web users or via `@triqradar_ma_bot` (`via Telegram` tag). Confirmed by drivers (`+15 min`) or auto-expired after `goneVotes >= 3` or TTL expiration. `Direct` (Live Only) mode strictly excludes seeded demo items.
2. **Fixed Speed Cameras (`Repères indicatifs (OSM / Communauté)`):** Fetched from OpenStreetMap Overpass (`node["highway"="speed_camera"]` across Morocco with 24h caching) and merged with curated indicative highway/national road reference points (`src/data/moroccoFixedRadars.ts`) when Overpass is rate-limited or unavailable.
3. **Historical Ambush Zones (`Estimation communautaire`):** Static community-estimated hotspot corridors (`src/data/moroccoAmbushZones.ts`) with time-of-day probability windows (`Morning`, `Afternoon`, `Night`), explicitly labeled as community estimates rather than official telemetry.

---

## Tech Stack & Architecture

- **Framework:** Next.js 16 (App Router), React 19, TypeScript (`strict: true`), Tailwind CSS v4
- **Mapping & Geo:** Leaflet (`ssr: false`), OpenStreetMap Tiles (`Tactique` CSS dark-filtered & `Clair`), Esri World Imagery (`Satellite`), Nominatim Geocoding, OSRM Routing, custom Haversine & tangent-plane projection engine (`src/lib/geo.ts`)
- **AI & Messaging:** Google Gemini (`gemini-3.5-flash-lite`) + deterministic regex/lexicon fallback (`src/lib/darijaParser.ts`), Telegram Bot API webhook (`src/lib/telegram.ts`)
- **Database & Hosting:** Supabase PostgreSQL + RLS (`supabase/schema.sql`), Vercel Serverless Functions
- **Testing:** Vitest (`tests/geo.test.ts`, `tests/darijaParser.test.ts`, `tests/copilot.test.ts`, `tests/telegram.test.ts`)

```text
public/
└── logo.svg                              # Standalone monochrome + signal-red vector brand mark
src/
├── app/
│   ├── api/
│   │   ├── geocode/route.ts              # Nominatim + Morocco local place lookup
│   │   ├── route/route.ts                # OSRM routing proxy + alternatives
│   │   ├── radars/fixed/route.ts         # Overpass speed_camera + 24h cache + fallback
│   │   ├── reports/route.ts              # Active reports CRUD + Demo/Live mode
│   │   ├── reports/[id]/vote/route.ts    # Confirm (+15m) / Gone (3x auto-expire)
│   │   ├── parse-report/route.ts         # Gemini 3.5 Flash Lite + Darija parser
│   │   └── telegram/
│   │       ├── webhook/route.ts          # Telegram updates, /check queries, location pins
│   │       └── setup/route.ts            # Protected webhook registration helper
│   └── page.tsx
├── components/
│   ├── TriqRadarApp.tsx                  # Full-bleed 100dvh orchestrator & sync shell
│   ├── TacticalMap.tsx                   # Custom Leaflet markers, routes, and structured popups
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
| `/api/radars/fixed` | `GET` | Overpass `speed_camera` feed (24h cached) + indicative dataset fallback |
| `/api/reports?mode=demo\|live` | `GET` / `POST` | List active reports (`45m` TTL) or create a new alert |
| `/api/reports/[id]/vote` | `POST` | Vote `confirm` (`+15 min`) or `gone` (`>= 3` auto-expires) |
| `/api/parse-report` | `POST` | Parse Darija/French text (`gemini-3.5-flash-lite` + fallback) & geocode |
| `/api/telegram/webhook` | `GET` / `POST` | Telegram Bot webhook (`x-telegram-bot-api-secret-token` verified) |
| `/api/telegram/setup` | `POST` | Registers webhook URL & secret via Telegram `setWebhook` |

---

## Production Setup (Supabase + Vercel + Telegram)

1. **Supabase:** Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor to create `public.reports`, indexes, RLS policy, and Realtime publication.
2. **Vercel:** Configure environment variables from [`.env.example`](.env.example) in Vercel Project Settings (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_APP_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GEMINI_API_KEY`, and optionally your public `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. **Telegram Webhook:** Run `npm run telegram:webhook` (or [`scripts/set-telegram-webhook.mjs`](scripts/set-telegram-webhook.mjs)) to bind `https://<your-domain>/api/telegram/webhook`.

---

## Disclaimer

TriqRadar is a community road-safety and speed-limit awareness tool intended to promote cautious driving and respect for Morocco's Code de la Route.
