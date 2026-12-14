import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createSeedDemoReports } from "@/data/demoReports";
import {
  DEFAULT_TTL_MS,
  EXTEND_TTL_MS,
  GONE_THRESHOLD,
  type CreateLiveReportInput,
  type ReportsRepository,
} from "@/lib/repositories/reportsRepository";
import type {
  DataMode,
  LiveReport,
  LiveReportSource,
  LiveReportType,
} from "@/types/triq";

interface SupabaseReportRow {
  id: string;
  type: LiveReportType;
  lat: number;
  lng: number;
  label: string;
  note: string | null;
  speed_limit: number | null;
  source: LiveReportSource;
  confirmations: number;
  gone_votes: number;
  created_at: string;
  expires_at: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function rowToLiveReport(row: SupabaseReportRow): LiveReport {
  return {
    id: row.id,
    type: row.type,
    lat: row.lat,
    lng: row.lng,
    locationLabel: row.label,
    ...(typeof row.speed_limit === "number"
      ? { speedLimit: row.speed_limit }
      : {}),
    note: row.note ?? "",
    source: row.source === "telegram" ? "telegram" : "web",
    createdAt: Date.parse(row.created_at) || Date.now(),
    expiresAt: Date.parse(row.expires_at) || Date.now() + DEFAULT_TTL_MS,
    confirmations: row.confirmations,
    goneVotes: row.gone_votes,
    isDemo: false,
    dismissedByCommunity: row.gone_votes >= GONE_THRESHOLD,
  };
}

export class SupabaseReportsRepository implements ReportsRepository {
  private readonly client: SupabaseClient;
  // Keeps demo seed votes functional during Demo Mode without mutating Postgres UUID rows
  private demoVotes = new Map<
    string,
    { confirmations: number; goneVotes: number; expiresAtOffsetMs: number }
  >();

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    const fetchWithTimeout: typeof fetch = async (input, init) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        return await fetch(input, {
          ...init,
          signal: init?.signal ?? controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        fetch: fetchWithTimeout,
      },
    });
  }

  async listActive(
    mode: DataMode,
    nowMs: number = Date.now(),
  ): Promise<LiveReport[]> {
    const nowIso = new Date(nowMs).toISOString();
    const { data, error } = await this.client
      .from("reports")
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .gt("expires_at", nowIso)
      .lt("gone_votes", GONE_THRESHOLD)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(`Supabase listActive failed: ${error.message}`);
    }

    const dbReports = ((data ?? []) as SupabaseReportRow[]).map(rowToLiveReport);

    if (mode === "live") {
      return dbReports;
    }

    const demoReports = createSeedDemoReports(nowMs)
      .map((seed) => {
        const override = this.demoVotes.get(seed.id);
        if (!override) return seed;
        return {
          ...seed,
          confirmations: seed.confirmations + override.confirmations,
          goneVotes: seed.goneVotes + override.goneVotes,
          expiresAt: seed.expiresAt + override.expiresAtOffsetMs,
          dismissedByCommunity:
            seed.goneVotes + override.goneVotes >= GONE_THRESHOLD,
        };
      })
      .filter((r) => !r.dismissedByCommunity && r.goneVotes < GONE_THRESHOLD);

    return [...dbReports, ...demoReports].sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }

  async create(
    input: CreateLiveReportInput,
    nowMs: number = Date.now(),
  ): Promise<LiveReport> {
    const createdIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + DEFAULT_TTL_MS).toISOString();

    const { data, error } = await this.client
      .from("reports")
      .insert({
        type: input.type,
        lat: input.lat,
        lng: input.lng,
        label: input.locationLabel.trim() || "Position Signalée",
        note: input.note.trim() || input.locationLabel.trim() || null,
        speed_limit:
          typeof input.speedLimit === "number" ? input.speedLimit : null,
        source: input.source ?? "web",
        confirmations: 1,
        gone_votes: 0,
        created_at: createdIso,
        expires_at: expiresIso,
      })
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .single();

    if (error || !data) {
      throw new Error(
        `Supabase create failed: ${error?.message ?? "no row returned"}`,
      );
    }

    return rowToLiveReport(data as SupabaseReportRow);
  }

  async vote(
    id: string,
    action: "confirm" | "gone",
    nowMs: number = Date.now(),
  ): Promise<LiveReport | null> {
    if (!UUID_REGEX.test(id)) {
      const demoSeed = createSeedDemoReports(nowMs).find((r) => r.id === id);
      if (!demoSeed) return null;
      const existing = this.demoVotes.get(id) ?? {
        confirmations: 0,
        goneVotes: 0,
        expiresAtOffsetMs: 0,
      };
      if (action === "confirm") {
        existing.confirmations += 1;
        existing.expiresAtOffsetMs += EXTEND_TTL_MS;
      } else {
        existing.goneVotes += 1;
      }
      this.demoVotes.set(id, existing);
      return {
        ...demoSeed,
        confirmations: demoSeed.confirmations + existing.confirmations,
        goneVotes: demoSeed.goneVotes + existing.goneVotes,
        expiresAt: demoSeed.expiresAt + existing.expiresAtOffsetMs,
        dismissedByCommunity:
          demoSeed.goneVotes + existing.goneVotes >= GONE_THRESHOLD,
      };
    }

    const { data: current, error: fetchError } = await this.client
      .from("reports")
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .eq("id", id)
      .maybeSingle();

    if (fetchError || !current) return null;
    const row = current as SupabaseReportRow;

    const patch =
      action === "confirm"
        ? {
            confirmations: row.confirmations + 1,
            expires_at: new Date(
              Math.max(Date.parse(row.expires_at) || nowMs, nowMs) +
                EXTEND_TTL_MS,
            ).toISOString(),
          }
        : {
            gone_votes: row.gone_votes + 1,
          };

    const { data: updated, error: updateError } = await this.client
      .from("reports")
      .update(patch)
      .eq("id", id)
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .single();

    if (updateError || !updated) return null;
    return rowToLiveReport(updated as SupabaseReportRow);
  }

  async updateType(
    id: string,
    type: LiveReportType,
  ): Promise<LiveReport | null> {
    if (!UUID_REGEX.test(id)) return null;

    const { data: updated, error } = await this.client
      .from("reports")
      .update({ type })
      .eq("id", id)
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .maybeSingle();

    if (error || !updated) return null;
    return rowToLiveReport(updated as SupabaseReportRow);
  }

  async resetDemoSeeds(nowMs: number = Date.now()): Promise<LiveReport[]> {
    this.demoVotes.clear();
    return this.listActive("demo", nowMs);
  }

  async listRecentForHeatmap(
    daysBack: number = 30,
    nowMs: number = Date.now(),
  ): Promise<LiveReport[]> {
    const cutoffIso = new Date(
      nowMs - daysBack * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { data, error } = await this.client
      .from("reports")
      .select(
        "id,type,lat,lng,label,note,speed_limit,source,confirmations,gone_votes,created_at,expires_at",
      )
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      throw new Error(`Supabase listRecentForHeatmap failed: ${error.message}`);
    }

    return ((data ?? []) as SupabaseReportRow[]).map(rowToLiveReport);
  }
}
