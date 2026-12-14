import type {
  CoPilotAlertStage,
  CoPilotAudioMode,
  CoPilotHazardAlert,
  Language,
} from "@/types/triq";

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  const Ctor =
    window.AudioContext ||
    (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!Ctor) return null;
  sharedAudioCtx = new Ctor();
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio API and SpeechSynthesis on a direct user gesture
 * (required by iOS Safari and mobile Chrome autoplay policies).
 */
export function unlockCoPilotAudio(): void {
  if (typeof window === "undefined") return;

  try {
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore audio context restrictions
  }

  try {
    if ("speechSynthesis" in window) {
      const warmup = new SpeechSynthesisUtterance("");
      warmup.volume = 0;
      window.speechSynthesis.speak(warmup);
    }
  } catch {
    // Ignore speech synthesis errors
  }
}

function scheduleTone(
  ctx: AudioContext,
  startOffsetSec: number,
  freqHz: number,
  durationSec: number,
  gainPeak: number,
  wave: OscillatorType = "sine",
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = wave;
  osc.frequency.setValueAtTime(freqHz, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playCoPilotChime(
  stage: Exclude<CoPilotAlertStage, "none">,
  isOverspeed: boolean,
): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx.resume();
  }

  if (stage === "early_500m" && !isOverspeed) {
    // Soft two-tone radar ping
    scheduleTone(ctx, 0, 660, 0.14, 0.16, "sine");
    scheduleTone(ctx, 0.16, 880, 0.18, 0.18, "sine");
  } else {
    // Urgent double/triple beep for 150m imminent or overspeeding
    scheduleTone(ctx, 0, 980, 0.11, 0.22, "triangle");
    scheduleTone(ctx, 0.14, 1240, 0.12, 0.24, "triangle");
    if (isOverspeed) {
      scheduleTone(ctx, 0.29, 1380, 0.15, 0.26, "triangle");
    }
  }
}

function pickVoiceForLanguage(language: Language): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  if (language === "dar") {
    return (
      voices.find((v) => v.lang.toLowerCase() === "ar-ma") ??
      voices.find((v) => v.lang.toLowerCase().startsWith("ar")) ??
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === "fr-ma") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("fr")) ??
    null
  );
}

export function buildCoPilotSpeechText(
  alert: CoPilotHazardAlert,
  language: Language,
): string {
  const dist = Math.max(50, Math.round(alert.distanceMeters / 10) * 10);
  const limit = alert.hazard.speedLimit;

  if (language === "dar") {
    const speedPart = limit ? `، السرعة ${limit}` : "";
    if (alert.hazard.kind === "fixed_radar") {
      return `انتبه، رادار ثابت قدامك على ${dist} متر${speedPart}`;
    }
    if (alert.hazard.kind === "ambush_zone") {
      return `انتبه، منطقة مراقبة معتادة قدامك على ${dist} متر`;
    }
    switch (alert.hazard.reportType) {
      case "tourelle":
        return `انتبه، رادار توريل قدامك على ${dist} متر${speedPart}`;
      case "autonomous":
        return `انتبه، رادار مستقل قدامك على ${dist} متر${speedPart}`;
      case "red_light":
        return `انتبه، رادار الضو الحمر قدامك على ${dist} متر`;
      case "unmarked_car":
        return `انتبه، سيارة مدنية بالرادار قدامك على ${dist} متر${speedPart}`;
      case "average_speed":
        return `انتبه، منطقة مراقبة السرعة المتوسطة على ${dist} متر${speedPart}`;
      case "mobile_radar":
        return `انتبه، كاين رادار متنقل قدامك على ${dist} متر${speedPart}`;
      case "checkpoint":
        return `انتبه، كاين براج قدامك على ${dist} متر`;
      default:
        return `رد البال، كاين خطر فـ الطريق على ${dist} متر`;
    }
  }

  const limitPart = limit ? ` Limite ${limit} kilomètres heure.` : "";
  const urgentPrefix =
    alert.stage === "imminent_150m" && alert.isOverspeed
      ? "Ralentissez ! "
      : "";

  if (alert.hazard.kind === "fixed_radar") {
    return `${urgentPrefix}Attention, radar fixe à ${dist} mètres.${limitPart}`;
  }
  if (alert.hazard.kind === "ambush_zone") {
    return `Attention, zone de contrôle fréquent à ${dist} mètres.`;
  }
  switch (alert.hazard.reportType) {
    case "tourelle":
      return `${urgentPrefix}Attention, radar tourelle double sens à ${dist} mètres.${limitPart}`;
    case "autonomous":
      return `${urgentPrefix}Attention, radar autonome à ${dist} mètres.${limitPart}`;
    case "red_light":
      return `Attention, radar feu rouge à ${dist} mètres.`;
    case "unmarked_car":
      return `${urgentPrefix}Attention, voiture banalisée signalée à ${dist} mètres.${limitPart}`;
    case "average_speed":
      return `${urgentPrefix}Entrée de zone radar tronçon à ${dist} mètres.${limitPart}`;
    case "mobile_radar":
      return `${urgentPrefix}Alerte radar mobile devant vous à ${dist} mètres.${limitPart}`;
    case "checkpoint":
      return `Attention, barrage de contrôle à ${dist} mètres.`;
    default:
      return `Danger signalé devant vous à ${dist} mètres.`;
  }
}

export function triggerCoPilotAlertAudio(
  alert: CoPilotHazardAlert,
  language: Language,
  audioMode: CoPilotAudioMode,
): void {
  if (audioMode === "muted" || typeof window === "undefined") return;

  playCoPilotChime(alert.stage, alert.isOverspeed);

  if (audioMode !== "voice_and_chime" || !("speechSynthesis" in window)) {
    return;
  }

  try {
    const text = buildCoPilotSpeechText(alert, language);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoiceForLanguage(language);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = language === "dar" ? "ar-MA" : "fr-FR";
    }
    utterance.rate = 1.03;
    utterance.pitch = 1.0;

    setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore speech synthesis failures
      }
    }, 220);
  } catch {
    // Ignore speech synthesis failures
  }
}

export function playCoPilotTestAudio(
  language: Language,
  audioMode: CoPilotAudioMode,
): void {
  unlockCoPilotAudio();
  const sampleMode: CoPilotAudioMode =
    audioMode === "muted" ? "chime_only" : audioMode;

  triggerCoPilotAlertAudio(
    {
      hazard: {
        id: "test-sample",
        kind: "fixed_radar",
        label: "Test Co-Pilot",
        lat: 35.1,
        lng: -2.93,
        speedLimit: 80,
      },
      distanceMeters: 500,
      stage: "early_500m",
      isOverspeed: false,
    },
    language,
    sampleMode,
  );
}
