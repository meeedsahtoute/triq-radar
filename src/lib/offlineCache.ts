import type {
  AmbushZone,
  FixedRadar,
  GeocodedPlace,
  RouteOption,
} from "@/types/triq";

const DB_NAME = "triq-radar-offline";
const DB_VERSION = 1;
const STORE_NAME = "routes";
const LOCAL_STORAGE_KEY = "triq_offline_routes_v1";

export interface OfflineSavedRoute {
  id: string;
  labelFr: string;
  labelDar: string;
  origin: GeocodedPlace;
  destination: GeocodedPlace;
  route: RouteOption;
  fixedRadars: FixedRadar[];
  ambushZones: AmbushZone[];
  savedAt: number;
}

function readLocalFallback(): OfflineSavedRoute[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineSavedRoute[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(routes: OfflineSavedRoute[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(routes));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveRouteOffline(
  entry: OfflineSavedRoute,
): Promise<OfflineSavedRoute[]> {
  const existing = readLocalFallback().filter((r) => r.id !== entry.id);
  const nextLocal = [entry, ...existing].slice(0, 12);
  writeLocalFallback(nextLocal);

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  return listOfflineRoutes();
}

export async function listOfflineRoutes(): Promise<OfflineSavedRoute[]> {
  const db = await openOfflineDb();
  if (db) {
    const idbItems = await new Promise<OfflineSavedRoute[] | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          db.close();
          const res = Array.isArray(req.result)
            ? (req.result as OfflineSavedRoute[])
            : [];
          resolve(res);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (idbItems && idbItems.length > 0) {
      return idbItems.sort((a, b) => b.savedAt - a.savedAt);
    }
  }
  return readLocalFallback().sort((a, b) => b.savedAt - a.savedAt);
}

export async function deleteOfflineRoute(
  id: string,
): Promise<OfflineSavedRoute[]> {
  const nextLocal = readLocalFallback().filter((r) => r.id !== id);
  writeLocalFallback(nextLocal);

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  return listOfflineRoutes();
}
