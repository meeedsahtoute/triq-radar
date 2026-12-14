export type Language = "dar" | "fr";

export type BasemapStyle = "dark" | "satellite" | "light";

export type TimeOfDayFilter = "all" | "morning" | "afternoon" | "night";

export type DataMode = "demo" | "live";

export type VehicleClass = "car" | "moto" | "truck";

export interface LatLng {
  lat: number;
  lng: number;
}

export type RadarVerificationStatus =
  | "osm_verified"
  | "lufop_verified"
  | "community_estimate";

export type FixedRadarKind =
  | "standard"
  | "tourelle"
  | "autonomous"
  | "red_light"
  | "average_speed";

export interface FixedRadar {
  id: string;
  lat: number;
  lng: number;
  name: string;
  road: string;
  city: string;
  speedLimit?: number;
  direction?: string;
  radarKind?: FixedRadarKind;
  bidirectional?: boolean;
  bearingDeg?: number;
  segmentLengthMeters?: number;
  source: "osm" | "lufop" | "curated";
  verificationStatus?: RadarVerificationStatus;
}

export type LiveReportType =
  | "mobile_radar"
  | "tourelle"
  | "autonomous"
  | "red_light"
  | "unmarked_car"
  | "average_speed"
  | "checkpoint"
  | "traffic"
  | "hazard";

export type LiveReportSource = "web" | "telegram" | "waze_live";

export interface LiveReport {
  id: string;
  type: LiveReportType;
  lat: number;
  lng: number;
  locationLabel: string;
  speedLimit?: number;
  note: string;
  source?: LiveReportSource;
  createdAt: number;
  expiresAt: number;
  confirmations: number;
  goneVotes: number;
  isDemo: boolean;
  dismissedByCommunity?: boolean;
}

export interface AmbushZone {
  id: string;
  nameFr: string;
  nameDar: string;
  roadName: string;
  city: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  typicalType: "mobile_radar" | "checkpoint";
  probabilities: Record<TimeOfDayFilter, number>;
  peakWindow: string;
  descriptionFr: string;
  descriptionDar: string;
  dataOrigin?: "historical_telemetry" | "community_estimate";
  sampleCount?: number;
}

export type RouteWeatherHazardKind =
  | "fog"
  | "heavy_rain"
  | "crosswind"
  | "clear";

export interface RouteWeatherSample {
  lat: number;
  lng: number;
  temperatureC: number;
  weatherCode: number;
  windSpeedKmh: number;
  visibilityMeters?: number;
  hazard: RouteWeatherHazardKind;
}

export interface RouteWeatherSummary {
  status: "ok" | "unavailable";
  overallHazard: RouteWeatherHazardKind;
  hazards: RouteWeatherHazardKind[];
  samples: RouteWeatherSample[];
  maxWindKmh: number;
  minVisibilityMeters?: number;
  minTempC: number;
  maxTempC: number;
  fetchedAt: number;
}

export interface GeocodedPlace {
  id: string;
  displayName: string;
  shortName: string;
  city?: string;
  region?: string;
  lat: number;
  lng: number;
  source: "nominatim" | "local";
}

export interface RouteOption {
  id: string;
  index: number;
  label: string;
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  isFallback?: boolean;
}

export type DetectedHazardKind = "fixed_radar" | "live_report" | "ambush_zone";

export interface DetectedHazard {
  id: string;
  kind: DetectedHazardKind;
  lat: number;
  lng: number;
  distanceFromRouteMeters: number;
  kmMarker: number;
  title: string;
  subtitle: string;
  speedLimit?: number;
  reportType?: LiveReportType;
  createdAt?: number;
  expiresAt?: number;
  confirmations?: number;
  goneVotes?: number;
  source?: LiveReportSource;
  ambushProbability?: number;
  peakWindow?: string;
  fixedRadar?: FixedRadar;
  liveReport?: LiveReport;
  ambushZone?: AmbushZone;
}

export type RiskLevel = "clear" | "caution" | "high_alert";

export interface RouteXRayResult {
  totalDistanceKm: number;
  durationMinutes: number;
  riskScore: number;
  riskLevel: RiskLevel;
  hazards: DetectedHazard[];
  counts: {
    fixedRadars: number;
    liveReports: number;
    ambushZones: number;
  };
}

export interface ParsedDarijaReport {
  type: LiveReportType;
  locationQuery: string;
  rawLocationPhrase: string;
  speedLimit?: number;
  roadName?: string;
  note: string;
  transcript?: string;
  confidence: number;
  matchedKeywords: string[];
  corridorEndpoints?: [string, string];
}

export interface RoutePreset {
  id: string;
  labelFr: string;
  labelDar: string;
  from: GeocodedPlace;
  to: GeocodedPlace;
}

export type CoPilotAudioMode = "voice_and_chime" | "chime_only" | "muted";

export type CoPilotDriveMode = "gps" | "simulate";

export type CoPilotAlertStage = "none" | "early_500m" | "imminent_150m";

export interface CoPilotHazard {
  id: string;
  kind: DetectedHazardKind;
  reportType?: LiveReportType;
  radarKind?: FixedRadarKind;
  bidirectional?: boolean;
  bearingDeg?: number;
  segmentLengthMeters?: number;
  label: string;
  lat: number;
  lng: number;
  speedLimit?: number;
  ambushProbability?: number;
}

export interface CoPilotHazardAlert {
  hazard: CoPilotHazard;
  distanceMeters: number;
  stage: Exclude<CoPilotAlertStage, "none">;
  isOverspeed: boolean;
}

export interface CoPilotClosestTelemetry {
  hazard: CoPilotHazard;
  distanceMeters: number;
  stage: CoPilotAlertStage;
  isOverspeed: boolean;
}

export interface ActiveAverageSpeedZone {
  hazardId: string;
  label: string;
  averageSpeedKmh: number;
  effectiveLimitKmh?: number;
  distanceCoveredMeters: number;
  distanceRemainingMeters: number;
  isOverspeed: boolean;
}
