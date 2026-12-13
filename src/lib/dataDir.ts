import os from "node:os";
import path from "node:path";

export function isServerlessReadOnlyEnv(): boolean {
  return (
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  );
}

/**
 * Resolves a writable directory for JSON fallbacks and Overpass caches.
 * Uses `TRIQ_DATA_DIR` if explicitly provided, `/tmp/triq-radar` on Vercel/serverless,
 * and `<cwd>/data` in local Node development.
 */
export function resolveWritableDataDir(): string {
  const override = process.env.TRIQ_DATA_DIR?.trim();
  if (override) return override;

  if (isServerlessReadOnlyEnv()) {
    return path.join(os.tmpdir(), "triq-radar");
  }

  return path.join(process.cwd(), "data");
}

export function resolveFallbackTmpFilePath(filename: string): string {
  return path.join(os.tmpdir(), "triq-radar", filename);
}
