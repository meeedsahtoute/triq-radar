import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createSeedDemoReports } from "@/data/demoReports";
import {
  resolveFallbackTmpFilePath,
  resolveWritableDataDir,
} from "@/lib/dataDir";
import { SupabaseReportsRepository } from "@/lib/repositories/supabaseReportsRepository";
import type {
  DataMode,
  LiveReport,
  LiveReportSource,
  LiveReportType,
} from "@/types/triq";

export const DEFAULT_TTL_MS = 45 * 60 * 1000;
export const EXTEND_TTL_MS = 15 * 60 * 1000;
export const GONE_THRESHOLD = 3;

export interface CreateLiveReportInput {
  type: LiveReportType;
  lat: number;
  lng: number;
  locationLabel: string;
  speedLimit?: number;
  note: string;
  source?: LiveReportSource;
}

export interface ReportsRepository {
  listActive(mode: DataMode, nowMs?: number): Promise<LiveReport[]>;
  listRecentForHeatmap?(
    daysBack?: number,
    nowMs?: number,
  ): Promise<LiveReport[]>;
  create(input: CreateLiveReportInput, nowMs?: number): Promise<LiveReport>;
  vote(
    id: string,
    action: "confirm" | "gone",
    nowMs?: number,
  ): Promise<LiveReport | null>;
  updateType(id: string, type: LiveReportType): Promise<LiveReport | null>;
  resetDemoSeeds(nowMs?: number): Promise<LiveReport[]>;
}

interface ReportsStoreShape {
  version: 1;
  reports: LiveReport[];
}

export function getReportsDataFilePath(): string {
  return path.join(resolveWritableDataDir(), "reports.json");
}

function isReportActive(report: LiveReport, nowMs: number): boolean {
  if (report.dismissedByCommunity) return false;
  if (report.goneVotes >= GONE_THRESHOLD) return false;
  return report.expiresAt > nowMs;
}

function isReadOnlyFsError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

export class JsonFileReportsRepository implements ReportsRepository {
  private writeQueue: Promise<unknown> = Promise.resolve();
  private filePath: string;
  private memoryFallbackReports: LiveReport[] | null = null;

  constructor(filePath?: string) {
    this.filePath = filePath ?? getReportsDataFilePath();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  private async readStore(nowMs: number): Promise<ReportsStoreShape> {
    if (this.memoryFallbackReports) {
      return { version: 1, reports: this.memoryFallbackReports };
    }

    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<ReportsStoreShape>;
      if (Array.isArray(parsed.reports)) {
        return { version: 1, reports: parsed.reports };
      }
    } catch {
      // File missing or invalid -> seed fresh store
    }

    const seeded: ReportsStoreShape = {
      version: 1,
      reports: createSeedDemoReports(nowMs),
    };
    await this.writeStore(seeded);
    return seeded;
  }

  private async writeToPath(
    targetPath: string,
    store: ReportsStoreShape,
  ): Promise<void> {
    const dir = path.dirname(targetPath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(tmpPath, targetPath);
  }

  private async writeStore(store: ReportsStoreShape): Promise<void> {
    try {
      await this.writeToPath(this.filePath, store);
    } catch (err) {
      if (isReadOnlyFsError(err)) {
        const tmpFallback = resolveFallbackTmpFilePath("reports.json");
        if (this.filePath !== tmpFallback) {
          this.filePath = tmpFallback;
          try {
            await this.writeToPath(tmpFallback, store);
            return;
          } catch {
            // Fall through to memory fallback
          }
        }
        this.memoryFallbackReports = store.reports;
        return;
      }
      throw err;
    }
  }

  async listActive(
    mode: DataMode,
    nowMs: number = Date.now(),
  ): Promise<LiveReport[]> {
    return this.enqueue(async () => {
      const store = await this.readStore(nowMs);
      let reports = store.reports;

      if (mode === "demo") {
        const hasActiveDemo = reports.some(
          (r) => r.isDemo && isReportActive(r, nowMs),
        );
        const hasAnyDismissedDemo = reports.some(
          (r) => r.isDemo && r.dismissedByCommunity,
        );
        if (!hasActiveDemo && !hasAnyDismissedDemo) {
          const userReports = reports.filter((r) => !r.isDemo);
          reports = [...createSeedDemoReports(nowMs), ...userReports];
          await this.writeStore({ version: 1, reports });
        }
      }

      return reports
        .filter((r) => (mode === "live" ? !r.isDemo : true))
        .filter((r) => isReportActive(r, nowMs))
        .sort((a, b) => b.createdAt - a.createdAt);
    });
  }

  async create(
    input: CreateLiveReportInput,
    nowMs: number = Date.now(),
  ): Promise<LiveReport> {
    return this.enqueue(async () => {
      const store = await this.readStore(nowMs);
      const report: LiveReport = {
        id: `rep-${crypto.randomUUID().slice(0, 8)}`,
        type: input.type,
        lat: input.lat,
        lng: input.lng,
        locationLabel: input.locationLabel.trim() || "Position Signalée",
        ...(typeof input.speedLimit === "number"
          ? { speedLimit: input.speedLimit }
          : {}),
        note: input.note.trim() || input.locationLabel.trim(),
        source: input.source ?? "web",
        createdAt: nowMs,
        expiresAt: nowMs + DEFAULT_TTL_MS,
        confirmations: 1,
        goneVotes: 0,
        isDemo: false,
      };

      const nextReports = [report, ...store.reports];
      await this.writeStore({ version: 1, reports: nextReports });
      return report;
    });
  }

  async vote(
    id: string,
    action: "confirm" | "gone",
    nowMs: number = Date.now(),
  ): Promise<LiveReport | null> {
    return this.enqueue(async () => {
      const store = await this.readStore(nowMs);
      const idx = store.reports.findIndex((r) => r.id === id);
      if (idx === -1) return null;

      const current = store.reports[idx];
      let updated: LiveReport;

      if (action === "confirm") {
        updated = {
          ...current,
          confirmations: current.confirmations + 1,
          expiresAt: Math.max(current.expiresAt, nowMs) + EXTEND_TTL_MS,
        };
      } else {
        const nextGone = current.goneVotes + 1;
        updated = {
          ...current,
          goneVotes: nextGone,
          dismissedByCommunity: nextGone >= GONE_THRESHOLD,
        };
      }

      const nextReports = [...store.reports];
      nextReports[idx] = updated;
      await this.writeStore({ version: 1, reports: nextReports });
      return updated;
    });
  }

  async updateType(
    id: string,
    type: LiveReportType,
  ): Promise<LiveReport | null> {
    return this.enqueue(async () => {
      const store = await this.readStore(Date.now());
      const idx = store.reports.findIndex((r) => r.id === id);
      if (idx === -1) return null;

      const updated: LiveReport = {
        ...store.reports[idx],
        type,
      };
      const nextReports = [...store.reports];
      nextReports[idx] = updated;
      await this.writeStore({ version: 1, reports: nextReports });
      return updated;
    });
  }

  async resetDemoSeeds(nowMs: number = Date.now()): Promise<LiveReport[]> {
    return this.enqueue(async () => {
      const store = await this.readStore(nowMs);
      const userReports = store.reports.filter((r) => !r.isDemo);
      const nextReports = [...createSeedDemoReports(nowMs), ...userReports];
      await this.writeStore({ version: 1, reports: nextReports });
      return nextReports.filter((r) => isReportActive(r, nowMs));
    });
  }

  async listRecentForHeatmap(
    daysBack: number = 30,
    nowMs: number = Date.now(),
  ): Promise<LiveReport[]> {
    return this.enqueue(async () => {
      const store = await this.readStore(nowMs);
      const cutoff = nowMs - daysBack * 24 * 60 * 60 * 1000;
      return store.reports.filter((r) => !r.isDemo && r.createdAt >= cutoff);
    });
  }
}

class ResilientReportsRepository implements ReportsRepository {
  constructor(
    private readonly primary: ReportsRepository,
    private readonly fallback: ReportsRepository,
  ) {}

  private async withFallback<T>(
    opName: string,
    runPrimary: () => Promise<T>,
    runFallback: () => Promise<T>,
  ): Promise<T> {
    try {
      return await runPrimary();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[TriqRadar] Primary repository (${opName}) failed, using fallback: ${msg}`);
      return runFallback();
    }
  }

  listActive(mode: DataMode, nowMs?: number): Promise<LiveReport[]> {
    return this.withFallback(
      "listActive",
      () => this.primary.listActive(mode, nowMs),
      () => this.fallback.listActive(mode, nowMs),
    );
  }

  create(input: CreateLiveReportInput, nowMs?: number): Promise<LiveReport> {
    return this.withFallback(
      "create",
      () => this.primary.create(input, nowMs),
      () => this.fallback.create(input, nowMs),
    );
  }

  vote(
    id: string,
    action: "confirm" | "gone",
    nowMs?: number,
  ): Promise<LiveReport | null> {
    return this.withFallback(
      "vote",
      () => this.primary.vote(id, action, nowMs),
      () => this.fallback.vote(id, action, nowMs),
    );
  }

  updateType(id: string, type: LiveReportType): Promise<LiveReport | null> {
    return this.withFallback(
      "updateType",
      () => this.primary.updateType(id, type),
      () => this.fallback.updateType(id, type),
    );
  }

  resetDemoSeeds(nowMs?: number): Promise<LiveReport[]> {
    return this.withFallback(
      "resetDemoSeeds",
      () => this.primary.resetDemoSeeds(nowMs),
      () => this.fallback.resetDemoSeeds(nowMs),
    );
  }

  listRecentForHeatmap(
    daysBack?: number,
    nowMs?: number,
  ): Promise<LiveReport[]> {
    return this.withFallback(
      "listRecentForHeatmap",
      () =>
        this.primary.listRecentForHeatmap
          ? this.primary.listRecentForHeatmap(daysBack, nowMs)
          : this.fallback.listRecentForHeatmap!(daysBack, nowMs),
      () =>
        this.fallback.listRecentForHeatmap
          ? this.fallback.listRecentForHeatmap(daysBack, nowMs)
          : Promise.resolve([]),
    );
  }
}

let singletonRepo: ReportsRepository | null = null;
let singletonConfigKey = "";

export function getReportsRepository(): ReportsRepository {
  const supabaseUrl =
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const dataPath = getReportsDataFilePath();

  const configKey =
    supabaseUrl && serviceKey
      ? `supabase:${supabaseUrl}|${dataPath}`
      : `json:${dataPath}`;

  if (!singletonRepo || singletonConfigKey !== configKey) {
    singletonConfigKey = configKey;
    const jsonFallback = new JsonFileReportsRepository(dataPath);
    singletonRepo =
      supabaseUrl && serviceKey
        ? new ResilientReportsRepository(
            new SupabaseReportsRepository(supabaseUrl, serviceKey),
            jsonFallback,
          )
        : jsonFallback;
  }

  return singletonRepo;
}
