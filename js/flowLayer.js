/**
 * Oslo Bysykkel - Flytvisualisering
 * FlowRenderer med ImageryTileLayer
 * Bruker Esri demo-tjeneste inntil egen UV-raster er publisert
 */

const ImageryTileLayer = await $arcgis.import("@arcgis/core/layers/ImageryTileLayer.js");
const FlowRenderer = await $arcgis.import("@arcgis/core/renderers/FlowRenderer.js");

/**
 * Oppretter FlowRenderer-lag
 * Bruker demo wind-tjeneste som placeholder — bytt til egen tjeneste
 * når UV-rasteren er publisert på ArcGIS Online (se config.js)
 */
export function initFlowLayer(map) {
  const serviceUrl = APP_CONFIG.flowServiceUrl || APP_CONFIG.demoFlowServiceUrl;

  const flowLayer = new ImageryTileLayer({
    url: serviceUrl,
    title: "Reisestrømmer",
    visible: false,  // Skjult som standard, vises med lag-bryter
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
