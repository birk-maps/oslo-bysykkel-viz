/**
 * Oslo Bysykkel - Konfigurasjon
 * Endre service-URL-er og innstillinger her
 */
const APP_CONFIG = {
  // Geodata Online Mørk kanvas basemap (ingen auth nødvendig)
  basemapUrl:
    "https://vector.services.geodataonline.no/arcgis/rest/services/GeocacheVector/GeocacheKanvasMork_WM/VectorTileServer",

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

  // Oppdateringsintervall i millisekunder (60 sek)
  refreshInterval: 60000,

  // Entur kollektivtransport — avgangstavler
  entur: {
    clientName: "geodata-bysykkelvis",
    journeyPlannerGraphQL: "https://api.entur.io/journey-planner/v3/graphql",
    // Holdeplasser vi viser på kartet
    stops: [
      {
        id: "NSR:StopPlace:58185",
        name: "Sandaker senter",
        lat: 59.939031,
        lon: 10.768812,
        lines: ["RUT:Line:12", "RUT:Line:15", "RUT:Line:18", "RUT:Line:30"]
      },
      {
        id: "NSR:StopPlace:6400",
        name: "Nordpolen skole",
        lat: 59.940295,
        lon: 10.772589,
        lines: ["RUT:Line:30", "RUT:Line:58"]
      }
    ]
  },

  // Fargeskjema — dempede, moderne farger
  colors: {
    bikesFull: [72, 199, 174],    // teal/grønn - mange sykler
    bikesHalf: [235, 180, 52],    // varm amber - halvfullt
    bikesEmpty: [219, 80, 74],    // dempet rød - tomt
    offline: [80, 80, 95],        // mørk grå - ute av drift
    flow: [123, 47, 247],         // lilla - flytlinjer
    accent: [72, 199, 174],       // teal - aksent
    tram: [0, 180, 255],          // blå - trikk
    bus: [255, 140, 0]            // oransje - buss
  }
};
