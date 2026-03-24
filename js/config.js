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

  // Historiske sykkelstrøm-tjenester (juli 2025, 4-timersperioder)
  flowPeriods: [
    { id: "h00_03", label: "00–04", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h00_03/ImageServer" },
    { id: "h04_07", label: "04–08", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h04_07/ImageServer" },
    { id: "h08_11", label: "08–12", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h08_11_2/ImageServer" },
    { id: "h12_15", label: "12–16", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h12_15/ImageServer" },
    { id: "h16_19", label: "16–20", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h16_19/ImageServer" },
    { id: "h20_23", label: "20–24", url: "https://tiledimageservices.arcgis.com/2JyTvMWQSnM2Vi8q/arcgis/rest/services/uv_flow_h20_23/ImageServer" }
  ],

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
    flow: [25, 100, 90],          // teal - Oslo Bysykkel-farge
    accent: [72, 199, 174],       // teal - aksent
    tram: [0, 180, 255],          // blå - trikk
    bus: [255, 140, 0]            // oransje - buss
  }
};
