import type {
  LatLng,
  RouteWeatherHazardKind,
  RouteWeatherSample,
  RouteWeatherSummary,
} from "@/types/triq";

const WEATHER_CACHE = new Map<
  string,
  { expiresAt: number; summary: RouteWeatherSummary }
>();
const CACHE_TTL_MS = 10 * 60 * 1000;

interface OpenMeteoCurrent {
  temperature_2m?: number;
  weather_code?: number;
  wind_speed_10m?: number;
  visibility?: number;
}

interface OpenMeteoSingleResponse {
  latitude?: number;
  longitude?: number;
  current?: OpenMeteoCurrent;
}

export function classifyWeatherCondition(input: {
  weatherCode: number;
  windSpeedKmh: number;
  visibilityMeters?: number;
}): RouteWeatherHazardKind {
  if (
    input.weatherCode === 45 ||
    input.weatherCode === 48 ||
    (typeof input.visibilityMeters === "number" &&
      input.visibilityMeters < 1000)
  ) {
    return "fog";
  }

  if (
    (input.weatherCode >= 63 && input.weatherCode <= 67) ||
    (input.weatherCode >= 81 && input.weatherCode <= 82) ||
    input.weatherCode >= 95
  ) {
    return "heavy_rain";
  }

  if (input.windSpeedKmh >= 45) {
    return "crosswind";
  }

  return "clear";
}

export function sampleRouteCoordinates(
  coords: LatLng[],
  targetCount: number = 5,
): LatLng[] {
  if (coords.length === 0) return [];
  const count = Math.max(1, Math.min(targetCount, coords.length));
  if (count === 1) return [coords[0]];

  const sampled: LatLng[] = [];
  for (let i = 0; i < count; i += 1) {
    const idx = Math.round((i / (count - 1)) * (coords.length - 1));
    sampled.push(coords[idx]);
  }
  return sampled;
}

function unavailableWeather(nowMs: number): RouteWeatherSummary {
  return {
    status: "unavailable",
    overallHazard: "clear",
    hazards: [],
    samples: [],
    maxWindKmh: 0,
    minTempC: 0,
    maxTempC: 0,
    fetchedAt: nowMs,
  };
}

export async function fetchRouteWeatherSummary(
  points: LatLng[],
  nowMs: number = Date.now(),
): Promise<RouteWeatherSummary> {
  const valid = points
    .filter(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        Math.abs(p.lat) <= 90 &&
        Math.abs(p.lng) <= 180,
    )
    .slice(0, 5);

  if (valid.length === 0) {
    return unavailableWeather(nowMs);
  }

  const cacheKey = valid
    .map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`)
    .join("|");
  const cached = WEATHER_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > nowMs) {
    return cached.summary;
  }

  try {
    const lats = valid.map((p) => p.lat.toFixed(4)).join(",");
    const lngs = valid.map((p) => p.lng.toFixed(4)).join(",");
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,weather_code,wind_speed_10m,visibility&timezone=auto`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const response = await fetch(url, {
      headers: {
        "User-Agent": "TriqRadar/1.0 (+https://triq-radar.vercel.app)",
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      return unavailableWeather(nowMs);
    }

    const rawJson: unknown = await response.json();
    const list: OpenMeteoSingleResponse[] = Array.isArray(rawJson)
      ? (rawJson as OpenMeteoSingleResponse[])
      : [rawJson as OpenMeteoSingleResponse];

    const samples: RouteWeatherSample[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      const pt = valid[i] ?? valid[0];
      const cur = item?.current;
      if (!cur) continue;

      const temperatureC =
        typeof cur.temperature_2m === "number" ? cur.temperature_2m : 20;
      const weatherCode =
        typeof cur.weather_code === "number" ? cur.weather_code : 0;
      const windSpeedKmh =
        typeof cur.wind_speed_10m === "number" ? cur.wind_speed_10m : 0;
      const visibilityMeters =
        typeof cur.visibility === "number" ? cur.visibility : undefined;

      const hazard = classifyWeatherCondition({
        weatherCode,
        windSpeedKmh,
        visibilityMeters,
      });

      samples.push({
        lat: pt.lat,
        lng: pt.lng,
        temperatureC: Math.round(temperatureC),
        weatherCode,
        windSpeedKmh: Math.round(windSpeedKmh),
        ...(typeof visibilityMeters === "number"
          ? { visibilityMeters: Math.round(visibilityMeters) }
          : {}),
        hazard,
      });
    }

    if (samples.length === 0) {
      return unavailableWeather(nowMs);
    }

    const hazardSet = new Set<RouteWeatherHazardKind>();
    for (const s of samples) {
      if (s.hazard !== "clear") {
        hazardSet.add(s.hazard);
      }
    }

    const hazards = [...hazardSet];
    const overallHazard: RouteWeatherHazardKind = hazardSet.has("fog")
      ? "fog"
      : hazardSet.has("heavy_rain")
        ? "heavy_rain"
        : hazardSet.has("crosswind")
          ? "crosswind"
          : "clear";

    const visibilities = samples
      .map((s) => s.visibilityMeters)
      .filter((v): v is number => typeof v === "number");

    const summary: RouteWeatherSummary = {
      status: "ok",
      overallHazard,
      hazards,
      samples,
      maxWindKmh: Math.max(...samples.map((s) => s.windSpeedKmh)),
      ...(visibilities.length > 0
        ? { minVisibilityMeters: Math.min(...visibilities) }
        : {}),
      minTempC: Math.min(...samples.map((s) => s.temperatureC)),
      maxTempC: Math.max(...samples.map((s) => s.temperatureC)),
      fetchedAt: nowMs,
    };

    WEATHER_CACHE.set(cacheKey, {
      expiresAt: nowMs + CACHE_TTL_MS,
      summary,
    });

    return summary;
  } catch {
    return unavailableWeather(nowMs);
  }
}
