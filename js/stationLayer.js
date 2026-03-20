/**
 * Oslo Bysykkel - Sanntidsstasjoner
 * Henter og viser stasjonsdata med fargekodede symboler
 */

const Graphic = await $arcgis.import("@arcgis/core/Graphic.js");
const Point = await $arcgis.import("@arcgis/core/geometry/Point.js");
const SimpleMarkerSymbol = await $arcgis.import("@arcgis/core/symbols/SimpleMarkerSymbol.js");

// Cache stasjonsinformasjon (endres sjelden)
let stationInfoCache = null;

/**
 * Henter stasjonsinformasjon (navn, posisjon, kapasitet)
 */
async function fetchStationInfo() {
  if (stationInfoCache) return stationInfoCache;

  const response = await fetch(APP_CONFIG.stationInfoUrl);
  const data = await response.json();
  const stations = {};

  for (const s of data.data.stations) {
    stations[s.station_id] = {
      id: s.station_id,
      name: s.name,
      address: s.address,
      lat: s.lat,
      lon: s.lon,
      capacity: s.capacity
    };
  }

  stationInfoCache = stations;
  return stations;
}

/**
 * Henter sanntidsstatus (tilgjengelighet)
 */
async function fetchStationStatus() {
  const response = await fetch(APP_CONFIG.stationStatusUrl);
  const data = await response.json();
  const statuses = {};

  for (const s of data.data.stations) {
    let ebikes = 0;
    let bikes = 0;
    if (s.vehicle_types_available) {
      for (const vt of s.vehicle_types_available) {
        if (vt.vehicle_type_id === "ebike") ebikes = vt.count;
        else bikes = vt.count;
      }
    }

    statuses[s.station_id] = {
      numBikes: s.num_bikes_available,
      numDocks: s.num_docks_available,
      ebikes: ebikes,
      regularBikes: bikes,
      isInstalled: s.is_installed,
      isRenting: s.is_renting,
      isReturning: s.is_returning
    };
  }

  return statuses;
}

/**
 * Beregner farge basert på tilgjengelighetsgrad
 */
function getAvailabilityColor(bikesAvailable, capacity) {
  if (capacity === 0) return APP_CONFIG.colors.offline;

  const ratio = bikesAvailable / capacity;

  if (ratio >= 0.6) return APP_CONFIG.colors.bikesFull;
  if (ratio >= 0.3) return APP_CONFIG.colors.bikesHalf;
  return APP_CONFIG.colors.bikesEmpty;
}

/**
 * Beregner symbolstørrelse basert på kapasitet
 */
function getSymbolSize(capacity) {
  const minSize = 8;
  const maxSize = 26;
  const minCap = 5;
  const maxCap = 50;
  const clamped = Math.max(minCap, Math.min(maxCap, capacity));
  return minSize + ((clamped - minCap) / (maxCap - minCap)) * (maxSize - minSize);
}

/**
 * Lager popup-innhold for en stasjon
 */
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
    </div>
  `;
}

/**
 * Oppretter graphics for alle stasjoner
 */
function createStationGraphics(stationInfo, statuses) {
  const graphics = [];

  for (const [id, info] of Object.entries(stationInfo)) {
    const status = statuses[id];
    if (!status) continue;

    const isActive = status.isInstalled && status.isRenting;
    const color = isActive
      ? getAvailabilityColor(status.numBikes, info.capacity)
      : APP_CONFIG.colors.offline;

    const size = getSymbolSize(info.capacity);

    const graphic = new Graphic({
      geometry: new Point({
        longitude: info.lon,
        latitude: info.lat
      }),
      symbol: new SimpleMarkerSymbol({
        color: [...color, 0.85],
        size: size,
        outline: {
          color: [255, 255, 255, 0.3],
          width: 1
        },
        style: "circle"
      }),
      attributes: {
        stationId: id,
        name: info.name,
        address: info.address,
        capacity: info.capacity,
        numBikes: status.numBikes,
        numDocks: status.numDocks,
        ebikes: status.ebikes,
        isActive: isActive
      },
      popupTemplate: {
        title: info.name,
        content: createPopupContent(info, status)
      }
    });

    graphics.push(graphic);
  }

  return graphics;
}

/**
 * Oppdaterer statistikk i sidepanelet
 */
function updateStats(statuses, stationInfo) {
  let totalBikes = 0;
  let totalDocks = 0;
  let totalEbikes = 0;
  let activeStations = 0;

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

/**
 * Initialiserer stasjonslaget med data
 */
export async function initStationLayer(view, stationLayer) {
  try {
    const [stationInfo, statuses] = await Promise.all([
      fetchStationInfo(),
      fetchStationStatus()
    ]);

    const graphics = createStationGraphics(stationInfo, statuses);
    stationLayer.removeAll();
    stationLayer.addMany(graphics);
    updateStats(statuses, stationInfo);

    console.log(`Lastet ${graphics.length} stasjoner`);
  } catch (error) {
    console.error("Feil ved lasting av stasjonsdata:", error);
  }
}

/**
 * Starter automatisk oppdatering
 */
export function startAutoRefresh(view, stationLayer) {
  setInterval(async () => {
    try {
      const stationInfo = await fetchStationInfo();
      const statuses = await fetchStationStatus();

      const graphics = createStationGraphics(stationInfo, statuses);
      stationLayer.removeAll();
      stationLayer.addMany(graphics);
      updateStats(statuses, stationInfo);
    } catch (error) {
      console.error("Feil ved oppdatering:", error);
    }
  }, APP_CONFIG.refreshInterval);
}
