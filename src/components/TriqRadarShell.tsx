"use client";

import dynamic from "next/dynamic";

const DynamicTriqRadarApp = dynamic(
  () => import("./TriqRadarApp").then((mod) => mod.TriqRadarApp),
  {
    ssr: false,
    loading: () => (
      <main className="flex h-screen w-screen items-center justify-center bg-[#090B10] font-mono text-xs text-slate-400">
        TriqRadar • Initialisation...
      </main>
    ),
  },
);

export function TriqRadarShell() {
  return <DynamicTriqRadarApp />;
}
