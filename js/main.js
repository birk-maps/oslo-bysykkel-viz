/**
 * Oslo Bysykkel - Hovedapplikasjon
 * Initialiserer kart med Geodata Online Mørk kanvas basemap
 */

async function initApp() {
  const [MapView, ArcGISMap, Basemap, VectorTileLayer, GraphicsLayer] =
    await Promise.all([
      $arcgis.import("@arcgis/core/views/MapView.js"),
      $arcgis.import("@arcgis/core/Map.js"),
      $arcgis.import("@arcgis/core/Basemap.js"),
      $arcgis.import("@arcgis/core/layers/VectorTileLayer.js"),
      $arcgis.import("@arcgis/core/layers/GraphicsLayer.js")
    ]);

  const darkBasemap = new Basemap({
    baseLayers: [
      new VectorTileLayer({
        url: APP_CONFIG.basemapUrl,
        title: "Geodata Mørk Kanvas"
      })
    ],
    title: "Mørk Kanvas",
    id: "geodata-mork"
  });

  // To separate lag: prikker og labels
  const stationLayer = new GraphicsLayer({ title: "Bysykkelstasjoner" });
  const labelLayer = new GraphicsLayer({ title: "Labels", minScale: 25000 });
  const stopLayer = new GraphicsLayer({ title: "Holdeplasser", visible: true });

  const map = new ArcGISMap({
    basemap: darkBasemap,
    layers: [stationLayer, labelLayer, stopLayer]
  });

  const view = new MapView({
    container: "viewDiv",
    map: map,
    center: APP_CONFIG.center,
    zoom: APP_CONFIG.zoom,
    ui: { components: [] },
    constraints: { minZoom: 11, maxZoom: 18 }
  });

  await view.when();
  console.log("Kart lastet med Geodata Online Mørk kanvas");

  currentView = view;
  currentStationLayer = stationLayer;
  currentLabelLayer = labelLayer;

  // Start sanntidsstasjoner
  await initStationLayer(view, stationLayer, labelLayer);
  startAutoRefresh(stationLayer, labelLayer);

  // Zoom-basert skalering av prikker
  view.watch("zoom", (zoom) => {
    updateSymbolSizes(stationLayer, labelLayer, zoom);
  });

  // Initialiser FlowRenderer
  const { flowLayer, ImageryTileLayerClass, FlowRendererClass } = await initFlowLayer(map);

  // Initialiser holdeplasser
  await initStopLayer(view, stopLayer);

  // Sett opp UI
  initUI(view, map, stationLayer, labelLayer, flowLayer, stopLayer, ImageryTileLayerClass, FlowRendererClass);
}

// ============================================================
// STASJONSDATA
// ============================================================

let stationInfoCache = null;
let currentView = null;
let lastStationInfo = null;
let lastStatuses = null;
let activeFilters = { full: true, half: true, empty: true, offline: true };
let currentStationLayer = null;
let currentLabelLayer = null;

async function fetchStationInfo() {
  if (stationInfoCache) return stationInfoCache;
  const response = await fetch(APP_CONFIG.stationInfoUrl);
  const data = await response.json();
  const stations = {};
  for (const s of data.data.stations) {
    stations[s.station_id] = {
      id: s.station_id, name: s.name, address: s.address,
      lat: s.lat, lon: s.lon, capacity: s.capacity
    };
  }
  stationInfoCache = stations;
  return stations;
}

async function fetchStationStatus() {
  const response = await fetch(APP_CONFIG.stationStatusUrl);
  const data = await response.json();
  const statuses = {};
  for (const s of data.data.stations) {
    let ebikes = 0;
    if (s.vehicle_types_available) {
      for (const vt of s.vehicle_types_available) {
        if (vt.vehicle_type_id === "ebike") ebikes = vt.count;
      }
    }
    statuses[s.station_id] = {
      numBikes: s.num_bikes_available,
      numDocks: s.num_docks_available,
      ebikes: ebikes,
      isInstalled: s.is_installed,
      isRenting: s.is_renting
    };
  }
  return statuses;
}

// ============================================================
// STASJONSLAG
// ============================================================

let Graphic, Point, SimpleMarkerSymbol, TextSymbol, PictureMarkerSymbol;

async function loadStationModules() {
  [Graphic, Point, SimpleMarkerSymbol, TextSymbol, PictureMarkerSymbol] = await Promise.all([
    $arcgis.import("@arcgis/core/Graphic.js"),
    $arcgis.import("@arcgis/core/geometry/Point.js"),
    $arcgis.import("@arcgis/core/symbols/SimpleMarkerSymbol.js"),
    $arcgis.import("@arcgis/core/symbols/TextSymbol.js"),
    $arcgis.import("@arcgis/core/symbols/PictureMarkerSymbol.js")
  ]);
}

function getStationCategory(bikesAvailable, capacity, isActive) {
  if (!isActive) return "offline";
  if (capacity === 0) return "offline";
  const ratio = bikesAvailable / capacity;
  if (ratio >= 0.6) return "full";
  if (ratio >= 0.3) return "half";
  return "empty";
}

function getCategoryColor(category) {
  switch (category) {
    case "full": return APP_CONFIG.colors.bikesFull;
    case "half": return APP_CONFIG.colors.bikesHalf;
    case "empty": return APP_CONFIG.colors.bikesEmpty;
    default: return APP_CONFIG.colors.offline;
  }
}

/**
 * Skalerer prikkstørrelse basert på zoom-nivå
 * Alle prikker er like store — bare zoom bestemmer størrelsen
 */
function getSymbolSize(capacity, zoom) {
  if (zoom >= 16) return 22;
  if (zoom >= 15) return 20;
  if (zoom >= 14) return 16;
  if (zoom >= 13) return 12;
  return 7;
}

function createPopupContent(info, status) {
  const ratio = info.capacity > 0 ? status.numBikes / info.capacity : 0;
  const levelClass = ratio >= 0.6 ? "high" : ratio >= 0.3 ? "medium" : "low";
  return `
    <div class="popup-station">
      <div class="stat-row">
        <span class="label">Sykler</span>
        <span class="value ${levelClass}">${status.numBikes}</span>
      </div>
      <div class="stat-row">
        <span class="label">E-sykler</span>
        <span class="value">${status.ebikes}</span>
      </div>
      <div class="stat-row">
        <span class="label">Ledige plasser</span>
        <span class="value">${status.numDocks}</span>
      </div>
      <div class="stat-row">
        <span class="label">Kapasitet</span>
        <span class="value">${info.capacity}</span>
      </div>
    </div>`;
}

function createStationGraphics(stationInfo, statuses, zoom) {
  const dots = [];
  const labels = [];

  for (const [id, info] of Object.entries(stationInfo)) {
    const status = statuses[id];
    if (!status) continue;
    const isActive = status.isInstalled && status.isRenting;
    const category = getStationCategory(status.numBikes, info.capacity, isActive);

    // Hopp over filtrerte kategorier
    if (!activeFilters[category]) continue;

    const color = getCategoryColor(category);

    const point = new Point({ longitude: info.lon, latitude: info.lat });
    const size = getSymbolSize(info.capacity, zoom);

    // Stasjonsprikk
    dots.push(new Graphic({
      geometry: point,
      symbol: new SimpleMarkerSymbol({
        color: [...color, 0.85],
        size: size,
        outline: { color: [255, 255, 255, 0.25], width: 0.5 },
        style: "circle"
      }),
      attributes: {
        stationId: id, name: info.name, capacity: info.capacity,
        numBikes: status.numBikes, numDocks: status.numDocks,
        ebikes: status.ebikes, isActive: isActive
      },
      popupTemplate: {
        title: info.name,
        content: createPopupContent(info, status)
      }
    }));

    // Tekst-label — vis bare ved zoom 14+
    if (zoom < 14) continue;
    const fontSize = size >= 20 ? 9 : 7;
    labels.push(new Graphic({
      geometry: point,
      symbol: new TextSymbol({
        text: String(status.numBikes),
        color: [20, 20, 30],
        font: { size: fontSize, family: "Avenir Next", weight: "bold" },
        haloColor: [255, 255, 255, 0.85],
        haloSize: 1.2
      })
    }));
  }

  return { dots, labels };
}

/**
 * Oppdaterer symbolstørrelser ved zoom-endring
 */
function updateSymbolSizes(stationLayer, labelLayer, zoom) {
  if (!lastStationInfo || !lastStatuses) return;

  const { dots, labels } = createStationGraphics(lastStationInfo, lastStatuses, zoom);
  stationLayer.removeAll();
  stationLayer.addMany(dots);
  labelLayer.removeAll();
  labelLayer.addMany(labels);
}

function updateStats(statuses, stationInfo) {
  let totalBikes = 0, totalDocks = 0, totalEbikes = 0, activeStations = 0;
  for (const [id, status] of Object.entries(statuses)) {
    if (!stationInfo[id]) continue;
    if (status.isInstalled && status.isRenting) {
      activeStations++;
      totalBikes += status.numBikes;
      totalDocks += status.numDocks;
      totalEbikes += status.ebikes;
    }
  }
  document.getElementById("total-bikes").textContent = totalBikes;
  document.getElementById("total-docks").textContent = totalDocks;
  document.getElementById("total-ebikes").textContent = totalEbikes;
  document.getElementById("total-stations").textContent = activeStations;
  document.getElementById("update-time").textContent =
    new Date().toLocaleTimeString("no-NO");
  document.getElementById("station-count").textContent =
    `${activeStations} stasjoner aktive`;
}

async function refreshStations(stationLayer, labelLayer) {
  const [stationInfo, statuses] = await Promise.all([
    fetchStationInfo(), fetchStationStatus()
  ]);

  lastStationInfo = stationInfo;
  lastStatuses = statuses;

  const zoom = currentView ? currentView.zoom : APP_CONFIG.zoom;
  const { dots, labels } = createStationGraphics(stationInfo, statuses, zoom);

  stationLayer.removeAll();
  stationLayer.addMany(dots);
  labelLayer.removeAll();
  labelLayer.addMany(labels);

  updateStats(statuses, stationInfo);
  return dots.length;
}

async function initStationLayer(view, stationLayer, labelLayer) {
  await loadStationModules();
  try {
    const count = await refreshStations(stationLayer, labelLayer);
    console.log(`Lastet ${count} stasjoner`);
  } catch (error) {
    console.error("Feil ved lasting av stasjonsdata:", error);
  }
}

function startAutoRefresh(stationLayer, labelLayer) {
  setInterval(async () => {
    try {
      await refreshStations(stationLayer, labelLayer);
    } catch (error) {
      console.error("Feil ved oppdatering:", error);
    }
  }, APP_CONFIG.refreshInterval);
}

// ============================================================
// FLYTVISUALISERING
// ============================================================

function buildFlowRenderer(FlowRenderer, overrides = {}) {
  const wavefront = (overrides.style === "wavefront");
  return new FlowRenderer({
    style: overrides.style ?? "flowline",
    density: overrides.density ?? (wavefront ? 1.2 : 1.5),
    trailWidth: overrides.trailWidth ?? (wavefront ? 8 : 2),
    trailLength: overrides.trailLength ?? (wavefront ? 10 : 100),
    flowSpeed: overrides.flowSpeed ?? 5,
    trailCap: wavefront ? "round" : "butt",
    maxSpeed: 700,
    flowRepresentation: "flow-from",
    visualVariables: [{
      type: "color",
      field: "Magnitude",
      stops: [
        { color: [255, 240, 80,  0.4], value: 0   },
        { color: [255, 160, 20,  0.7], value: 100 },
        { color: [230, 40,  20,  0.9], value: 300 },
        { color: [180, 0,   80,  1.0], value: 700 }
      ]
    }]
  });
}

async function initFlowLayer(map) {
  const [ImageryTileLayer, FlowRenderer] = await Promise.all([
    $arcgis.import("@arcgis/core/layers/ImageryTileLayer.js"),
    $arcgis.import("@arcgis/core/renderers/FlowRenderer.js")
  ]);

  const defaultPeriod = APP_CONFIG.flowPeriods[2]; // 08–12 morgenrush

  const flowLayer = new ImageryTileLayer({
    url: defaultPeriod.url,
    title: "Reisestrømmer",
    visible: false,
    renderer: buildFlowRenderer(FlowRenderer),
    blendMode: "screen",
    effect: "bloom(1.0, 0.8px, 0)"
  });

  map.add(flowLayer);

  return { flowLayer, ImageryTileLayerClass: ImageryTileLayer, FlowRendererClass: FlowRenderer };
}

// ============================================================
// HOLDEPLASSER (Entur avgangstavle)
// ============================================================

/**
 * Henter neste avganger for en holdeplass, filtrert på angitte linjer
 */
async function fetchDepartures(stopId) {
  const query = `{
    stopPlace(id: "${stopId}") {
      name
      estimatedCalls(numberOfDepartures: 12) {
        expectedDepartureTime
        realtime
        destinationDisplay { frontText }
        serviceJourney {
          line { publicCode transportMode }
        }
      }
    }
  }`;

  const response = await fetch(APP_CONFIG.entur.journeyPlannerGraphQL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "ET-Client-Name": APP_CONFIG.entur.clientName
    },
    body: JSON.stringify({ query })
  });

  const data = await response.json();
  return data.data?.stopPlace?.estimatedCalls || [];
}

function createDeparturePopup(stopName, departures) {
  if (departures.length === 0) return "<p>Ingen avganger funnet</p>";

  // Grupper avganger etter destinasjon (retning)
  const groups = {};
  for (const d of departures) {
    const dest = d.destinationDisplay.frontText;
    if (!groups[dest]) groups[dest] = [];
    groups[dest].push(d);
  }

  // Finn transporttyper for ikon
  const modes = new Set(departures.map(d => d.serviceJourney.line.transportMode));
  const icons = [];
  if (modes.has("tram")) icons.push('<span class="dep-mode-icon">&#x1F68B;</span>');
  if (modes.has("bus")) icons.push('<span class="dep-mode-icon">&#x1F68D;</span>');

  // Bygg retningsgrupper
  let groupsHtml = "";
  for (const [dest, deps] of Object.entries(groups)) {
    const times = deps.map(d => {
      const time = new Date(d.expectedDepartureTime);
      const now = new Date();
      const diffMin = Math.round((time - now) / 60000);
      const timeStr = diffMin <= 0 ? "Nå" : diffMin < 60 ? `${diffMin} min` : time.toLocaleTimeString("no-NO", { hour: "2-digit", minute: "2-digit" });
      const mode = d.serviceJourney.line.transportMode;
      const lineCode = d.serviceJourney.line.publicCode;
      const colorClass = mode === "tram" ? "tram" : "bus";
      return { lineCode, colorClass, timeStr, urgent: diffMin <= 3 };
    });

    const timeBadges = times.slice(0, 4).map(t =>
      `<span class="dep-next-time${t.urgent ? ' urgent' : ''}">${t.timeStr}</span>`
    ).join("");

    const lineCode = times[0].lineCode;
    const colorClass = times[0].colorClass;

    groupsHtml += `<div class="dep-direction">
      <div class="dep-dir-header">
        <span class="dep-line ${colorClass}">${lineCode}</span>
        <span class="dep-dir-dest">${dest}</span>
      </div>
      <div class="dep-dir-times">${timeBadges}</div>
    </div>`;
  }

  return `<div class="dep-board">
    <div class="dep-title">${icons.join(" ")} ${stopName}</div>
    ${groupsHtml}
  </div>`;
}

/**
 * Lager SVG data-URL for holdeplass-ikon
 * Firkant med avrundede hjørner + trikk/buss-ikon inni
 */
function createStopIconSvg(hasTram, hasBus) {
  // Trikk+buss = blå, kun buss = rød, kun trikk = blå
  const bgColor = hasBus && !hasTram ? "#cc1818" : "#00b4ff";

  // Trikk-ikon — sentrert i 30x30 viewBox
  const tramIcon = `<g fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round">
    <rect x="9" y="7" width="12" height="13" rx="2"/>
    <line x1="15" y1="7" x2="15" y2="4"/>
    <line x1="9" y1="15" x2="21" y2="15"/>
    <circle cx="12" cy="17.5" r="1" fill="white"/>
    <circle cx="18" cy="17.5" r="1" fill="white"/>
    <line x1="11" y1="20" x2="9" y2="23"/>
    <line x1="19" y1="20" x2="21" y2="23"/>
  </g>`;

  // Buss-ikon — sentrert i 30x30 viewBox
  const busIcon = `<g fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round">
    <rect x="8" y="7" width="14" height="13" rx="3"/>
    <rect x="10" y="9" width="10" height="5" rx="1"/>
    <line x1="8" y1="16" x2="22" y2="16"/>
    <circle cx="11.5" cy="20" r="1.2" fill="white"/>
    <circle cx="18.5" cy="20" r="1.2" fill="white"/>
    <line x1="8" y1="20" x2="8" y2="22"/>
    <line x1="22" y1="20" x2="22" y2="22"/>
  </g>`;

  const icon = hasTram ? tramIcon : busIcon;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
    <rect x="1" y="1" width="28" height="28" rx="6" fill="${bgColor}" stroke="white" stroke-width="1.5"/>
    ${icon}
  </svg>`;

  return "data:image/svg+xml;base64," + btoa(svg);
}

async function initStopLayer(view, stopLayer) {
  for (const stop of APP_CONFIG.entur.stops) {
    const stopPoint = new Point({ longitude: stop.lon, latitude: stop.lat });

    // Bestem om stoppet har trikk og/eller buss
    const hasTram = stop.lines.some(l => ["RUT:Line:12", "RUT:Line:15", "RUT:Line:18"].includes(l));
    const hasBus = stop.lines.some(l => ["RUT:Line:30", "RUT:Line:58"].includes(l));
    const iconUrl = createStopIconSvg(hasTram, hasBus);

    // Holdeplass-markør
    stopLayer.add(new Graphic({
      geometry: stopPoint,
      symbol: new PictureMarkerSymbol({
        url: iconUrl,
        width: 24,
        height: 24
      }),
      attributes: { stopId: stop.id, stopName: stop.name, lines: JSON.stringify(stop.lines) },
      popupTemplate: {
        title: stop.name,
        content: loadDepartureContent
      }
    }));

    // Navn-label
    stopLayer.add(new Graphic({
      geometry: stopPoint,
      symbol: new TextSymbol({
        text: stop.name,
        color: [255, 255, 255],
        font: { size: 9, family: "Avenir Next", weight: "bold" },
        haloColor: [0, 0, 0, 0.7],
        haloSize: 1.5,
        yoffset: 18
      })
    }));
  }

  console.log(`Holdeplasser: ${APP_CONFIG.entur.stops.length} stopp lagt til`);
}

/**
 * Dynamisk popup: henter sanntidsavganger fra Entur når bruker klikker
 */
function loadDepartureContent(feature) {
  const stopId = feature.graphic.attributes.stopId;
  const stopName = feature.graphic.attributes.stopName;

  const container = document.createElement("div");
  container.innerHTML = '<p style="color: #a0a0b0; padding: 8px 0;">Henter avganger...</p>';

  fetchDepartures(stopId).then(departures => {
    container.innerHTML = createDeparturePopup(stopName, departures);
  }).catch(() => {
    container.innerHTML = '<p style="color: #db504a;">Kunne ikke hente avganger</p>';
  });

  return container;
}

// ============================================================
// UI-KONTROLLER
// ============================================================

function initUI(view, map, stationLayer, labelLayer, flowLayer, stopLayer, ImageryTileLayer, FlowRenderer) {
  // Mutable ref so sliders always point to the current layer
  const flowRef = { layer: flowLayer };
  const allBtns = ["btn-realtime", "btn-flow"];

  function setActiveMode(activeBtn) {
    allBtns.forEach(id => document.getElementById(id).classList.remove("active"));
    document.getElementById(activeBtn).classList.add("active");
  }

  document.getElementById("btn-realtime").addEventListener("click", () => {
    stationLayer.visible = true;
    labelLayer.visible = true;
    flowRef.layer.visible = false;
    stopLayer.visible = true;
    setActiveMode("btn-realtime");
    document.getElementById("legend-container").style.display = "block";
    document.getElementById("transport-legend").style.display = "block";
    document.getElementById("flow-controls").style.display = "none";
  });

  document.getElementById("btn-flow").addEventListener("click", () => {
    stationLayer.visible = false;
    labelLayer.visible = false;
    flowRef.layer.visible = true;
    stopLayer.visible = false;
    setActiveMode("btn-flow");
    document.getElementById("legend-container").style.display = "none";
    document.getElementById("transport-legend").style.display = "none";
    document.getElementById("flow-controls").style.display = "block";
  });

  // Flowline / Wavefront toggle — bytter ut laget for å tvinge ny renderer
  let currentStyle = "flowline";
  document.querySelectorAll(".trail-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      if (btn.dataset.trailType === currentStyle) return;
      currentStyle = btn.dataset.trailType;
      document.querySelectorAll(".trail-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      const oldR = flowRef.layer.renderer;
      map.remove(flowRef.layer);
      const newLayer = new ImageryTileLayer({
        url: flowRef.layer.url || APP_CONFIG.flowPeriods[2].url,
        title: "Reisestrømmer",
        visible: true,
        renderer: buildFlowRenderer(FlowRenderer, {
          style: currentStyle,
          density: oldR.density,
          trailWidth: null,   // reset til stil-default
          trailLength: null,
          flowSpeed: oldR.flowSpeed
        }),
        blendMode: "screen",
        effect: "bloom(1.0, 0.8px, 0)"
      });
      map.add(newLayer);
      flowRef.layer = newLayer;
    });
  });

  // Koble opp flow-stil-sliders
  function bindSlider(sliderId, valueId, prop) {
    const slider = document.getElementById(sliderId);
    const label = document.getElementById(valueId);
    slider.addEventListener("input", () => {
      const val = parseFloat(slider.value);
      label.textContent = val;
      const r = flowRef.layer.renderer.clone();
      r[prop] = val;
      flowRef.layer.renderer = r;
    });
  }
  bindSlider("sl-density", "val-density", "density");
  bindSlider("sl-speed",   "val-speed",   "flowSpeed");
  bindSlider("sl-length",  "val-length",  "trailLength");
  bindSlider("sl-width",   "val-width",   "trailWidth");

  // Periodeknapper — bytter ut laget helt for å tvinge reload
  const periodBtnsDiv = document.getElementById("period-btns");
  let activePeriodId = APP_CONFIG.flowPeriods[2].id;
  APP_CONFIG.flowPeriods.forEach(period => {
    const btn = document.createElement("button");
    btn.textContent = period.label;
    btn.className = "period-btn" + (period.id === activePeriodId ? " active" : "");
    btn.addEventListener("click", () => {
      if (period.id === activePeriodId) return;
      activePeriodId = period.id;
      periodBtnsDiv.querySelectorAll(".period-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      // Les nåværende renderer-innstillinger
      const oldRenderer = flowRef.layer.renderer;
      const overrides = {
        style: currentStyle,
        density: oldRenderer.density,
        trailWidth: oldRenderer.trailWidth,
        trailLength: oldRenderer.trailLength,
        flowSpeed: oldRenderer.flowSpeed
      };

      // Fjern gammelt lag, legg til nytt med ny URL
      map.remove(flowRef.layer);
      const newLayer = new ImageryTileLayer({
        url: period.url,
        title: "Reisestrømmer",
        visible: true,
        renderer: buildFlowRenderer(FlowRenderer, overrides),
        blendMode: "screen",
        effect: "bloom(1.0, 0.8px, 0)"
      });
      map.add(newLayer);
      flowRef.layer = newLayer;
    });
    periodBtnsDiv.appendChild(btn);
  });

  document.getElementById("sidebar-toggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("collapsed");
  });

  // Filter-checkboxer
  document.querySelectorAll("[data-filter]").forEach((checkbox) => {
    checkbox.addEventListener("change", (e) => {
      activeFilters[e.target.dataset.filter] = e.target.checked;
      if (lastStationInfo && lastStatuses) {
        updateSymbolSizes(currentStationLayer, currentLabelLayer, view.zoom);
      }
    });
  });
}

// ============================================================
// START
// ============================================================

initApp().catch(err => console.error("App-feil:", err));
