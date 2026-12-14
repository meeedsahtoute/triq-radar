import type {
  Language,
  LiveReportType,
  RiskLevel,
  TimeOfDayFilter,
  VehicleClass,
} from "@/types/triq";

export interface Translations {
  appName: string;
  tagline: string;
  originPlaceholder: string;
  destinationPlaceholder: string;
  swapRoute: string;
  scanRoute: string;
  scanning: string;
  presetsLabel: string;
  routeOptions: string;
  primaryRoute: string;
  altRoute: string;
  riskScoreLabel: string;
  riskBadges: Record<RiskLevel, string>;
  riskDescriptions: Record<RiskLevel, string>;
  fixedCountLabel: string;
  liveCountLabel: string;
  ambushCountLabel: string;
  timelineTitle: string;
  timelineEmptyTitle: string;
  timelineEmptyHint: string;
  noRouteSelectedTitle: string;
  noRouteSelectedHint: string;
  kmPrefix: string;
  bufferTag: string;
  darijaBarPlaceholder: string;
  darijaBarButton: string;
  darijaListening: string;
  darijaPreviewTitle: string;
  darijaPublishBtn: string;
  darijaCancelBtn: string;
  darijaConfidence: string;
  reportAlertBtn: string;
  tapMapBanner: string;
  useMyGpsBtn: string;
  cancelBtn: string;
  publishReportBtn: string;
  reportModalTitle: string;
  reportLocationLabel: string;
  reportSpeedLimitLabel: string;
  reportNoteLabel: string;
  reportNotePlaceholder: string;
  alertTypes: Record<LiveReportType, string>;
  stillThereBtn: string;
  goneBtn: string;
  ttlRemaining: string;
  confirmationsLabel: string;
  layersTitle: string;
  layerFixed: string;
  layerLive: string;
  layerAmbush: string;
  ambushTitle: string;
  timeFilters: Record<TimeOfDayFilter, string>;
  probabilityLabel: string;
  peakWindowLabel: string;
  demoModeLabel: string;
  liveOnlyLabel: string;
  resetDemoBtn: string;
  basemapDark: string;
  basemapSatellite: string;
  basemapLight: string;
  locateMe: string;
  infoTitle: string;
  disclaimerHeading: string;
  disclaimerBody: string;
  architectureNote: string;
  fixedRadarSourceOsm: string;
  fixedRadarSourceCurated: string;
  ambushEstimationTag: string;
  routeFallbackNotice: string;
  sheetExpand: string;
  sheetCollapse: string;
  copilotButton: string;
  copilotTitle: string;
  copilotStopBtn: string;
  copilotLiveGps: string;
  copilotSimulateBtn: string;
  copilotPauseBtn: string;
  copilotResumeBtn: string;
  copilotTestAudioBtn: string;
  copilotAudioModes: {
    voice_and_chime: string;
    chime_only: string;
    muted: string;
  };
  copilotAutoFollow: string;
  copilotWakeLockOn: string;
  copilotWakeLockOff: string;
  copilotIncludeAmbush: string;
  copilotNoHazardAhead: string;
  copilotNoRouteForSim: string;
  copilotOverspeedBadge: string;
  copilotApproachEarly: string;
  copilotApproachImminent: string;
  copilotGpsDenied: string;
  copilotGpsUnsupported: string;
  copilotGpsWaiting: string;
  copilotSimulatingLabel: string;
  tabXray: string;
  tabLive: string;
  tabReport: string;
  panelCollapse: string;
  panelExpand: string;
  pickOnMapBtn: string;
  liveAlertsEmptyTitle: string;
  liveAlertsEmptyHint: string;
  quickReportSectionTitle: string;
  mapDropSectionTitle: string;
  viaTelegramTag: string;
  vehicleClasses: Record<VehicleClass, string>;
  voiceRecordStart: string;
  voiceRecordStop: string;
  voiceTranscribing: string;
  voiceTranscriptLabel: string;
  voiceUnsupported: string;
  tollEstimateLabel: string;
  tollIndicativeNote: string;
  saveOfflineBtn: string;
  savedOfflineBtn: string;
  offlineSavedSection: string;
  offlineLoadedToast: string;
  narsaPortalLink: string;
  fineEstimateLabel: string;
  copilotVisualFlash: string;
  copilotAverageZoneLabel: string;
  copilotRemainingSuffix: string;
  layerWaze: string;
  viaWazeTag: string;
  wazeReadOnlyNote: string;
  fixedRadarSourceLufop: string;
  ambushTelemetryTag: string;
  ambushSamplesLabel: string;
  weatherSectionLabel: string;
  weatherFog: string;
  weatherRain: string;
  weatherWind: string;
  weatherClear: string;
  weatherUnavailable: string;
  camera3D: string;
  camera2D: string;
  compassReset: string;
  webglUnavailableTitle: string;
  webglUnavailableBody: string;
}

export const I18N: Record<Language, Translations> = {
  fr: {
    appName: "TriqRadar",
    tagline: "Veille routière · Maroc",
    originPlaceholder: "Point de départ (ex: Nador, Casablanca)",
    destinationPlaceholder: "Destination (ex: Oujda, Al Hoceima)",
    swapRoute: "Inverser départ / arrivée",
    scanRoute: "Analyser l'itinéraire",
    scanning: "Analyse spatiale...",
    presetsLabel: "Axes rapides",
    routeOptions: "Itinéraires disponibles",
    primaryRoute: "Principal",
    altRoute: "Alternative",
    riskScoreLabel: "Indice de vigilance",
    riskBadges: {
      clear: "CLEAR · VOIE DÉGAGÉE",
      caution: "ATTENTION · ZONES HABITUELLES",
      high_alert: "ALERTE · SIGNALEMENTS ACTIFS",
    },
    riskDescriptions: {
      clear: "Peu de points de contrôle détectés dans le corridor de 200m.",
      caution:
        "Zones d'embuscade connues et radars fixes sur cet axe. Gardez l'allure légale.",
      high_alert:
        "Alertes communautaires en direct actives sur votre trajet. Vigilance maximale.",
    },
    fixedCountLabel: "Radars fixes",
    liveCountLabel: "Alertes live",
    ambushCountLabel: "Zones fréquentes",
    timelineTitle: "Chronologie Kilométrique",
    timelineEmptyTitle: "Aucun point détecté dans le corridor 200m",
    timelineEmptyHint:
      "Votre itinéraire est dégagé pour les capteurs actifs et les zones connues.",
    noRouteSelectedTitle: "Inspectez votre route avant de démarrer",
    noRouteSelectedHint:
      "Choisissez un axe rapide ou entrez un départ et une destination au Maroc pour lancer le scan 200m.",
    kmPrefix: "KM",
    bufferTag: "à moins de 200m",
    darijaBarPlaceholder:
      'Signalement rapide (ex: "kayn radar mtehrrek f dakhla d selouane...")',
    darijaBarButton: "Analyser",
    darijaListening: "Écoute...",
    darijaPreviewTitle: "Aperçu du signalement détecté",
    darijaPublishBtn: "Publier sur la carte",
    darijaCancelBtn: "Annuler",
    darijaConfidence: "Confiance",
    reportAlertBtn: "Signaler",
    tapMapBanner: "Touchez un point sur la carte pour placer l'alerte — ou",
    useMyGpsBtn: "Ma position GPS",
    cancelBtn: "Annuler",
    publishReportBtn: "Publier l'alerte (45 min)",
    reportModalTitle: "Nouveau signalement communautaire",
    reportLocationLabel: "Repère / Ville",
    reportSpeedLimitLabel: "Limitation (optionnel)",
    reportNoteLabel: "Détails (Darija ou Français)",
    reportNotePlaceholder: "Ex: Contrôle jumelles après le rond-point...",
    alertTypes: {
      mobile_radar: "Radar Mobile / Laser",
      tourelle: "Radar Tourelle (2 sens)",
      autonomous: "Radar Autonome (PoliScan)",
      red_light: "Radar Feu Rouge",
      unmarked_car: "Voiture Banalisée",
      average_speed: "Radar Tronçon",
      checkpoint: "Barrage Police / Gendarmerie",
      traffic: "Embouteillage",
      hazard: "Danger / Accident",
    },
    stillThereBtn: "Toujours là",
    goneBtn: "Parti",
    ttlRemaining: "Expire dans",
    confirmationsLabel: "confirmations",
    layersTitle: "Couches",
    layerFixed: "Radars Fixes",
    layerLive: "Direct",
    layerAmbush: "Zones Habituelles",
    ambushTitle: "Zones habituelles",
    timeFilters: {
      all: "24h",
      morning: "07h–12h",
      afternoon: "12h–18h",
      night: "18h–02h",
    },
    probabilityLabel: "probabilité",
    peakWindowLabel: "Pic habituel",
    demoModeLabel: "Démo",
    liveOnlyLabel: "Direct",
    resetDemoBtn: "Réinitialiser démo",
    basemapDark: "Tactique",
    basemapSatellite: "Satellite",
    basemapLight: "Clair",
    locateMe: "Centrer sur ma position",
    infoTitle: "À propos de TriqRadar & Mentions",
    disclaimerHeading: "Outil communautaire de sécurité routière",
    disclaimerBody:
      "TriqRadar est une plateforme citoyenne de sensibilisation aux limitations de vitesse, aux zones accidentogènes et aux ralentissements au Maroc. Les données communautaires expirent automatiquement et sont fournies à titre indicatif afin d'encourager une conduite prudente et conforme au Code de la Route.",
    architectureNote:
      "Sources 100% ouvertes : OpenFreeMap 3D (vecteur & bâtiments), relief Mapzen Terrarium, Overpass/Nominatim, OSRM & Open-Meteo.",
    fixedRadarSourceOsm: "OpenStreetMap vérifié",
    fixedRadarSourceCurated: "Estimation communautaire",
    ambushEstimationTag: "Estimation communautaire",
    routeFallbackNotice:
      "Itinéraire estimé (OSRM temporairement ralenti) — distance approximative.",
    sheetExpand: "Voir le X-Ray",
    sheetCollapse: "Réduire",
    copilotButton: "Co-Pilot",
    copilotTitle: "Mode Co-Pilot Audio",
    copilotStopBtn: "Arrêter",
    copilotLiveGps: "GPS Direct",
    copilotSimulateBtn: "Simuler le trajet",
    copilotPauseBtn: "Pause",
    copilotResumeBtn: "Reprendre",
    copilotTestAudioBtn: "Tester audio",
    copilotAudioModes: {
      voice_and_chime: "Voix + Bip",
      chime_only: "Bip seul",
      muted: "Muet",
    },
    copilotAutoFollow: "Suivi carte",
    copilotWakeLockOn: "Écran actif",
    copilotWakeLockOff: "Veille auto",
    copilotIncludeAmbush: "Alertes كماين",
    copilotNoHazardAhead: "Aucun radar détecté devant vous dans les 500m",
    copilotNoRouteForSim: "Sélectionnez un trajet pour lancer la simulation.",
    copilotOverspeedBadge: "SURVITESSE",
    copilotApproachEarly: "Approche < 500m",
    copilotApproachImminent: "IMMINENT < 150m",
    copilotGpsDenied:
      "Permission GPS refusée — utilisez « Simuler le trajet » pour tester.",
    copilotGpsUnsupported: "GPS non supporté par ce navigateur.",
    copilotGpsWaiting: "Acquisition du signal GPS...",
    copilotSimulatingLabel: "Simulation itinéraire",
    tabXray: "Itinéraire",
    tabLive: "Direct",
    tabReport: "Signaler",
    panelCollapse: "Réduire le panneau",
    panelExpand: "Ouvrir le panneau",
    pickOnMapBtn: "Choisir sur la carte",
    liveAlertsEmptyTitle: "Aucun signalement actif",
    liveAlertsEmptyHint:
      "Les alertes signalées sur le web ou Telegram expirent automatiquement après 45 minutes.",
    quickReportSectionTitle: "Signalement rapide (Darija / Français)",
    mapDropSectionTitle: "Placer un repère précis",
    viaTelegramTag: "via Telegram",
    vehicleClasses: {
      car: "Voiture",
      moto: "Moto",
      truck: "Camion",
    },
    voiceRecordStart: "Note vocale",
    voiceRecordStop: "Arrêter",
    voiceTranscribing: "Transcription audio...",
    voiceTranscriptLabel: "Transcription",
    voiceUnsupported: "Micro indisponible",
    tollEstimateLabel: "Péage ADM estimé",
    tollIndicativeNote: "Tarif indicatif ADM",
    saveOfflineBtn: "Sauvegarder hors ligne",
    savedOfflineBtn: "Hors ligne prêt",
    offlineSavedSection: "Trajets hors ligne",
    offlineLoadedToast: "Trajet hors ligne chargé",
    narsaPortalLink: "Portail Infractions NARSA",
    fineEstimateLabel: "Code 52-05",
    copilotVisualFlash: "Flash écran",
    copilotAverageZoneLabel: "Zone Tronçon",
    copilotRemainingSuffix: "restants",
    layerWaze: "Flux Waze (expérimental)",
    viaWazeTag: "via Waze",
    wazeReadOnlyNote: "Flux externe lecture seule",
    fixedRadarSourceLufop: "Lufop vérifié",
    ambushTelemetryTag: "Télémétrie historique",
    ambushSamplesLabel: "signalements",
    weatherSectionLabel: "Météo trajet",
    weatherFog: "Brouillard dense",
    weatherRain: "Pluie / Orage",
    weatherWind: "Vent fort",
    weatherClear: "Temps dégagé",
    weatherUnavailable: "Météo indisponible",
    camera3D: "3D",
    camera2D: "2D",
    compassReset: "Réinitialiser le nord",
    webglUnavailableTitle: "Vue WebGL 3D indisponible",
    webglUnavailableBody:
      "L'accélération WebGL est désactivée sur ce navigateur. Les analyses d'itinéraire et le Co-Pilot restent accessibles.",
  },
  dar: {
    appName: "TriqRadar",
    tagline: "مراقبة الطريق · المغرب",
    originPlaceholder: "نقطة الانطلاق (مثلا: الناظور، كازا)",
    destinationPlaceholder: "الوجهة (مثلا: وجدة، الحسيمة)",
    swapRoute: "بدّل الانطلاق والوجهة",
    scanRoute: "تحليل المسار",
    scanning: "جاري فحص الطريق...",
    presetsLabel: "طرق سريعة",
    routeOptions: "المسارات المتوفرة",
    primaryRoute: "الرئيسي",
    altRoute: "بديل",
    riskScoreLabel: "مؤشر اليقظة",
    riskBadges: {
      clear: "طريق مسرحة",
      caution: "مناطق معتادة",
      high_alert: "تنبيهات حية",
    },
    riskDescriptions: {
      clear: "ما كاينش تنبيهات خطيرة ف هاد المسار ف حدود 200 متر.",
      caution:
        "كاين رادارات ثابتة ومناطق معتادة د المراقبة. التزم بالسرعة القانونية.",
      high_alert:
        "كاين بلاغات حية دابا ف هاد الطريق! رد البال ونقّص من السرعة.",
    },
    fixedCountLabel: "رادارات ثابتة",
    liveCountLabel: "بلاغات حية",
    ambushCountLabel: "كماين معتادة",
    timelineTitle: "تتبع الطريق بالكيلومتر",
    timelineEmptyTitle: "الطريق خاوية ف هاد المحور (200m)",
    timelineEmptyHint: "ما تّسجل حتى رادار أو بلاغ قريب من هاد المسار.",
    noRouteSelectedTitle: "راقب طريقك قبل ما تخرج من الدار",
    noRouteSelectedHint:
      "ختار شي طريق جاهز ولا كتب نقطة الانطلاق والوجهة باش تشوف كاع الرادارات والبراجات.",
    kmPrefix: "كم",
    bufferTag: "على بعد أقل من 200م",
    darijaBarPlaceholder:
      'بلّغ بالدارجة (مثلا: "كاين رادار متحرك ف الدخلة د سلوان...")',
    darijaBarButton: "تحليل",
    darijaListening: "كنسمعك...",
    darijaPreviewTitle: "تأكيد البلاغ المكتشف",
    darijaPublishBtn: "نشر ف الخريطة",
    darijaCancelBtn: "إلغاء",
    darijaConfidence: "دقة الفهم",
    reportAlertBtn: "بلّغ دابا",
    tapMapBanner: "برك ف أي بلاصة ف الخريطة باش تحط التنبيه — ولا",
    useMyGpsBtn: "موقعي GPS",
    cancelBtn: "إلغاء",
    publishReportBtn: "نشر البلاغ (45 دقيقة)",
    reportModalTitle: "إضافة بلاغ حي جديد",
    reportLocationLabel: "البلاصة / المدينة",
    reportSpeedLimitLabel: "السرعة المحددة (اختياري)",
    reportNoteLabel: "ملاحظة للسائقين",
    reportNotePlaceholder: "مثلا: كاين رادار ليزر مورا الروند بوان...",
    alertTypes: {
      mobile_radar: "رادار متنقل / ليزر",
      tourelle: "رادار توريل (2 اتجاهات)",
      autonomous: "رادار مستقل (PoliScan)",
      red_light: "رادار الضو الحمر",
      unmarked_car: "سيارة مدنية بالرادار",
      average_speed: "رادار السرعة المتوسطة",
      checkpoint: "براج (بوليس / جدارمية)",
      traffic: "ازدحام / زحمة",
      hazard: "خطر فـ الطريق / كسيدة",
    },
    stillThereBtn: "مازال كاين",
    goneBtn: "مشى",
    ttlRemaining: "كيسالي ف",
    confirmationsLabel: "تأكيدات",
    layersTitle: "الطبقات",
    layerFixed: "رادار ثابت",
    layerLive: "بلاغات حية",
    layerAmbush: "الكماين المعتادة",
    ambushTitle: "الكماين المعتادة",
    timeFilters: {
      all: "24h",
      morning: "07h–12h",
      afternoon: "12h–18h",
      night: "18h–02h",
    },
    probabilityLabel: "احتمال",
    peakWindowLabel: "الوقت المعتاد",
    demoModeLabel: "تجريبي",
    liveOnlyLabel: "مباشر",
    resetDemoBtn: "إعادة أمثلة التجربة",
    basemapDark: "تكتيكي",
    basemapSatellite: "قمر صناعي",
    basemapLight: "فاتح",
    locateMe: "تحديد موقعي",
    infoTitle: "معلومات حول TriqRadar",
    disclaimerHeading: "أداة مجتمعية للسلامة الطرقية",
    disclaimerBody:
      "TriqRadar منصة تعاونية للتوعية باحترام السرعة القانونية وتفادي المخاطر والحوادث ف طرق المغرب. البلاغات الحية كتنتهي تلقائيا وكتهدف لتشجيع السياقة الحذرة واحترام قانون السير.",
    architectureNote:
      "مصادر مجانية 100%: خرائط OpenFreeMap 3D والتضاريس، OpenStreetMap (Overpass و Nominatim)، OSRM و Open-Meteo.",
    fixedRadarSourceOsm: "OpenStreetMap موثق",
    fixedRadarSourceCurated: "تقدير مجتمعي",
    ambushEstimationTag: "تقدير مجتمعي",
    routeFallbackNotice:
      "مسار تقريبي (سيرفر المسارات تقيل شوية دابا).",
    sheetExpand: "شوف تحليل الطريق",
    sheetCollapse: "طوي",
    copilotButton: "Co-Pilot",
    copilotTitle: "وضع السياقة الصوتي",
    copilotStopBtn: "إيقاف",
    copilotLiveGps: "GPS مباشر",
    copilotSimulateBtn: "جرب السياقة",
    copilotPauseBtn: "توقيف مؤقت",
    copilotResumeBtn: "متابعة",
    copilotTestAudioBtn: "تجربة الصوت",
    copilotAudioModes: {
      voice_and_chime: "صوت + رنة",
      chime_only: "رنة فقط",
      muted: "صامت",
    },
    copilotAutoFollow: "تتبع الخريطة",
    copilotWakeLockOn: "الشاشة شاعلة",
    copilotWakeLockOff: "شاشة عادية",
    copilotIncludeAmbush: "تنبيه الكماين",
    copilotNoHazardAhead: "ما كاين حتى رادار قدامك ف 500 متر",
    copilotNoRouteForSim: "ختار شي طريق باش تبدا المحاكاة.",
    copilotOverspeedBadge: "سرعة زائدة",
    copilotApproachEarly: "قريب < 500م",
    copilotApproachImminent: "قدامك نيشان < 150م",
    copilotGpsDenied:
      "رفض صلاحية GPS — استعمل « جرب السياقة » للتجربة.",
    copilotGpsUnsupported: "المتصفح ما كيدعمش GPS.",
    copilotGpsWaiting: "جاري تحديد موقع GPS...",
    copilotSimulatingLabel: "محاكاة الطريق",
    tabXray: "المسار",
    tabLive: "مباشر",
    tabReport: "تبليغ",
    panelCollapse: "طوي القائمة",
    panelExpand: "فتح القائمة",
    pickOnMapBtn: "ختار ف الخريطة",
    liveAlertsEmptyTitle: "ما كاين حتى بلاغ حي دابا",
    liveAlertsEmptyHint:
      "البلاغات المنشورة ف الموقع أو عبر تيليغرام كتسالي تلقائيا من بعد 45 دقيقة.",
    quickReportSectionTitle: "تبليغ سريع (دارجة / فرنسية)",
    mapDropSectionTitle: "تحديد نقطة مباشرة",
    viaTelegramTag: "via Telegram",
    vehicleClasses: {
      car: "سيارة",
      moto: "موطور",
      truck: "كاميو",
    },
    voiceRecordStart: "تسجيل صوتي",
    voiceRecordStop: "وقف",
    voiceTranscribing: "جاري تحليل الصوت...",
    voiceTranscriptLabel: "الكلام المسجل",
    voiceUnsupported: "الميكرو ما خدامش",
    tollEstimateLabel: "أداء الطريق السيار (تقدير)",
    tollIndicativeNote: "تقدير تعريفة ADM",
    saveOfflineBtn: "حفظ المسار بلا أنترنيت",
    savedOfflineBtn: "محفوظ بلا أنترنيت",
    offlineSavedSection: "مسارات بلا أنترنيت",
    offlineLoadedToast: "تم فتح المسار المحفوظ",
    narsaPortalLink: "بوابة مخالفات السير NARSA",
    fineEstimateLabel: "قانون السير 52-05",
    copilotVisualFlash: "ومضة تنبيه",
    copilotAverageZoneLabel: "مراقبة السرعة المتوسطة",
    copilotRemainingSuffix: "متبقي",
    layerWaze: "بلاغات Waze (تجريبي)",
    viaWazeTag: "عبر Waze",
    wazeReadOnlyNote: "معطيات خارجية للقراءة فقط",
    fixedRadarSourceLufop: "Lufop موثق",
    ambushTelemetryTag: "بيانات تاريخية مسجلة",
    ambushSamplesLabel: "بلاغات",
    weatherSectionLabel: "طقس الطريق",
    weatherFog: "ضباب كثيف",
    weatherRain: "شتا قوية / رعد",
    weatherWind: "ريح قوية",
    weatherClear: "جو صافي",
    weatherUnavailable: "بيانات الطقس ما متوفراش",
    camera3D: "3D",
    camera2D: "2D",
    compassReset: "توجيه للشمال",
    webglUnavailableTitle: "العرض ثلاثي الأبعاد ما خدامش",
    webglUnavailableBody:
      "هاد المتصفح ما كيدعمش WebGL حاليا. تحليل المسارات و Co-Pilot باقيين خدامين عادي.",
  },
};
