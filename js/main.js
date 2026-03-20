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

  const map = new ArcGISMap({
    basemap: darkBasemap,
    layers: [stationLayer, labelLayer]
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
  const flowLayer = await initFlowLayer(map);

  // Sett opp UI
  initUI(view, stationLayer, labelLayer, flowLayer);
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

let Graphic, Point, SimpleMarkerSymbol, TextSymbol;

async function loadStationModules() {
  [Graphic, Point, SimpleMarkerSymbol, TextSymbol] = await Promise.all([
    $arcgis.import("@arcgis/core/Graphic.js"),
    $arcgis.import("@arcgis/core/geometry/Point.js"),
    $arcgis.import("@arcgis/core/symbols/SimpleMarkerSymbol.js"),
    $arcgis.import("@arcgis/core/symbols/TextSymbol.js")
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
 * Zoom 11-12: små prikker, zoom 14+: store prikker
 */
function getZoomScale(zoom) {
  if (zoom >= 15) return 1.0;
  if (zoom <= 12) return 0.35;
  return 0.35 + (zoom - 12) / (15 - 12) * 0.65;
}

function getSymbolSize(capacity, zoom) {
  const baseMin = 18, baseMax = 34, minCap = 5, maxCap = 50;
  const clamped = Math.max(minCap, Math.min(maxCap, capacity));
  const baseSize = baseMin + ((clamped - minCap) / (maxCap - minCap)) * (baseMax - baseMin);
  return baseSize * getZoomScale(zoom);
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

    // Tekst-label
    const fontSize = Math.max(7, Math.round(size * 0.38));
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

async function initFlowLayer(map) {
  const [ImageryTileLayer, FlowRenderer] = await Promise.all([
    $arcgis.import("@arcgis/core/layers/ImageryTileLayer.js"),
    $arcgis.import("@arcgis/core/renderers/FlowRenderer.js")
  ]);

  const serviceUrl = APP_CONFIG.flowServiceUrl || APP_CONFIG.demoFlowServiceUrl;

  const flowLayer = new ImageryTileLayer({
    url: serviceUrl,
    title: "Reisestrømmer",
    visible: false,
    renderer: new FlowRenderer({
      density: 0.8,
      trailWidth: 1.5,
      trailLength: 200,
      flowSpeed: 10,
      color: [...APP_CONFIG.colors.flow, 0.8],
      flowRepresentation: "flow-from"
    }),
    blendMode: "screen",
    effect: "bloom(1.2, 0.5px, 0.2)"
  });

  map.add(flowLayer);

  if (!APP_CONFIG.flowServiceUrl) {
    console.log("FlowRenderer: Bruker demo wind-tjeneste (placeholder)");
  }

  return flowLayer;
}

// ============================================================
// UI-KONTROLLER
// ============================================================

function initUI(view, stationLayer, labelLayer, flowLayer) {
  document.getElementById("btn-realtime").addEventListener("click", () => {
    stationLayer.visible = true;
    labelLayer.visible = true;
    flowLayer.visible = false;
    document.getElementById("btn-realtime").classList.add("active");
    document.getElementById("btn-flow").classList.remove("active");
    document.getElementById("legend-container").style.display = "block";
  });

  document.getElementById("btn-flow").addEventListener("click", () => {
    stationLayer.visible = false;
    labelLayer.visible = false;
    flowLayer.visible = true;
    document.getElementById("btn-flow").classList.add("active");
    document.getElementById("btn-realtime").classList.remove("active");
    document.getElementById("legend-container").style.display = "none";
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
