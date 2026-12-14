"use client";

import {
  AlertTriangle,
  Car,
  CarFront,
  Cpu,
  Gauge,
  Radar,
  Radio,
  Shield,
  TrafficCone,
} from "lucide-react";
import type { LiveReportType } from "@/types/triq";

export function ReportTypeIcon({
  type,
  className = "h-3.5 w-3.5",
}: {
  type: LiveReportType;
  className?: string;
}) {
  switch (type) {
    case "tourelle":
      return <Radio className={className} strokeWidth={1.75} />;
    case "autonomous":
      return <Cpu className={className} strokeWidth={1.75} />;
    case "red_light":
      return <TrafficCone className={className} strokeWidth={1.75} />;
    case "unmarked_car":
      return <Car className={className} strokeWidth={1.75} />;
    case "average_speed":
      return <Gauge className={className} strokeWidth={1.75} />;
    case "mobile_radar":
      return <Radar className={className} strokeWidth={1.75} />;
    case "checkpoint":
      return <Shield className={className} strokeWidth={1.75} />;
    case "traffic":
      return <CarFront className={className} strokeWidth={1.75} />;
    case "hazard":
      return <AlertTriangle className={className} strokeWidth={1.75} />;
  }
}
