/**
 * Oslo Bysykkel - UI-kontroller
 * Håndterer lag-bryter, sidebar og interaksjon
 */

/**
 * Initialiserer alle UI-kontroller
 */
export function initUI(view, stationLayer, flowLayer) {
  setupLayerToggle(stationLayer, flowLayer);
  setupSidebarToggle();
}

/**
 * Lag-bryter mellom Sanntid og Strømmer
 */
function setupLayerToggle(stationLayer, flowLayer) {
  const btnRealtime = document.getElementById("btn-realtime");
  const btnFlow = document.getElementById("btn-flow");

  btnRealtime.addEventListener("click", () => {
    stationLayer.visible = true;
    flowLayer.visible = false;
    btnRealtime.classList.add("active");
    btnFlow.classList.remove("active");
    document.getElementById("legend-container").style.display = "block";
  });

  btnFlow.addEventListener("click", () => {
    stationLayer.visible = false;
    flowLayer.visible = true;
    btnFlow.classList.add("active");
    btnRealtime.classList.remove("active");
    document.getElementById("legend-container").style.display = "none";
  });
}

/**
 * Sidebar vis/skjul
 */
function setupSidebarToggle() {
  const sidebar = document.getElementById("sidebar");
  const toggle = document.getElementById("sidebar-toggle");

  toggle.addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
  });
}
