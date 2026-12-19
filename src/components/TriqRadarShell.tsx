"use client";

import dynamic from "next/dynamic";

const DynamicTriqRadarApp = dynamic(
  () => import("./TriqRadarApp").then((mod) => mod.TriqRadarApp),
  {
    ssr: false,
    loading: () => (
      <main className="flex h-screen w-screen items-center justify-center bg-canvas text-xs font-medium tracking-wide text-ink-muted">
        TriqRadar · Initialisation
      </main>
    ),
  },
);

export function TriqRadarShell() {
  return <DynamicTriqRadarApp />;
}
