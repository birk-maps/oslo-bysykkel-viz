/**
 * Oslo Bysykkel - Konfigurasjon
 * Endre API-nøkkel og service-URL-er her
 */
var APP_CONFIG = {
  // ArcGIS API Key - hent fra https://developers.arcgis.com/
  // Trenger "Basemaps" scope
  apiKey: "DIN_API_NOKKEL_HER",

  // GBFS sanntidsendepunkter (ingen autentisering nødvendig)
  stationInfoUrl:
    "https://gbfs.urbansharing.com/oslobysykkel.no/station_information.json",
  stationStatusUrl:
    "https://gbfs.urbansharing.com/oslobysykkel.no/station_status.json",

  // Publisert FlowRenderer imagery service fra ArcGIS Online
  // Fylles inn etter at UV-raster er publisert (se Fase 3 i planen)
  flowServiceUrl: "",

  // Esri demo wind service - brukes som placeholder til egen tjeneste er klar
  demoFlowServiceUrl:
    "https://tiledimageservices.arcgis.com/V6ZHFr6zdgNZuVG0/arcgis/rest/services/NOAA_METAR_Wind_StdTime_Tiles/ImageServer",

  // Kartstandarder
  center: [10.75, 59.92],
  zoom: 13,
  basemap: "dark-gray-vector",

  // Oppdateringsintervall i millisekunder (15 sek)
  refreshInterval: 15000,

  // Fargeskjema
  colors: {
    bikesFull: [0, 212, 255],     // cyan - mange sykler
    bikesHalf: [255, 215, 0],     // gull - halvfullt
    bikesEmpty: [255, 107, 53],   // oransje - tomt
    offline: [85, 85, 85],        // grå - ute av drift
    flow: [123, 47, 247],         // lilla - flytlinjer
    accent: [0, 212, 255]         // cyan - aksent
  }
};
