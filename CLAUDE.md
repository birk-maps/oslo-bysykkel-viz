# Oslo Bysykkel Visualiseringsapp

## Prosjektstruktur
```
Bysykkel/
  index.html          - Hovedside, laster ArcGIS JS API 5.0 via CDN
  css/style.css       - Mørkt tema, Ruter-stil avgangstavle, popup-overrides
  js/config.js        - Konfigurasjon: API-URLer, holdeplasser, farger
  js/main.js          - Alt i én fil: kart, stasjoner, holdeplasser, flow, UI
```

## Teknisk stack
- **ArcGIS Maps SDK for JavaScript 5.0** via CDN (ES modules, `$arcgis.import()`)
- **Basemap:** Geodata Online Mørk Kanvas (VectorTileLayer, ingen auth)
- **Hosting:** GitHub Pages (birk-maps/oslo-bysykkel-viz)
- **Ingen build-tools** — ren HTML/CSS/JS, server med `npx serve -l 5500`

## Datakilder (alle åpne, ingen auth)
- **Oslo Bysykkel GBFS:** `gbfs.urbansharing.com/oslobysykkel.no/` — sanntid stasjoner
- **Entur Journey Planner GraphQL:** `api.entur.io/journey-planner/v3/graphql` — avgangstider
  - Header: `ET-Client-Name: geodata-bysykkelvis`
  - Merk: `whiteListedLines` finnes IKKE som argument på `estimatedCalls` — bruk uten linjefilter
  - Merk: Ruter leverer IKKE sanntids kjøretøyposisjoner via Entur vehicles API
- **Historiske UV-raster:** ArcGIS Online ImageServer (tiledimageservices.arcgis.com) — 6 tjenester, én per 4-timersperiode

## Holdeplasser i appen
- **Sandaker senter** (NSR:StopPlace:58185) — trikk 12, 15, 18 + buss 30 — blå ikon
- **Nordpolen skole** (NSR:StopPlace:6400) — buss 30, 58 — rød ikon

## Historiske sykkelstrømmer (FlowRenderer)
- 6 UV-raster ImageServer-tjenester publisert fra ArcGIS Pro (CRF-format med VECTOR_UV-metadata)
- Perioder: 00–04, 04–08, 08–12, 12–16, 16–20, 20–24 (data fra juli 2025)
- Ruter beregnet med arcpy.nax.Route mot lokalt NVDB-nettverk (EPSG:25833), cachet i route_cache.json
- FlowRenderer krever ImageServer med `dataType: esriImageServiceDataTypeVector-UV` — må settes i CRF, kan IKKE overstyres i JavaScript
- Støtter Flowline og Wavefront stil, samt sliders for tetthet/hastighet/sporlengde/sporbredde
- Lag byttes ut helt (map.remove + map.add) ved periode- og stilbytte for å tvinge ny renderer

## Viktige mønstre
- Moduler lastes med `$arcgis.import()` (IKKE AMD require)
- `view.watch()` er deprecated i 5.0 — bruk `reactiveUtils.watch()`
- `view.popup.on()` finnes IKKE i 5.0
- Popup-innhold kan være en funksjon som returnerer DOM-element (brukes for avgangstavler)
- Holdeplass-ikoner er inline SVG som base64 data-URL i PictureMarkerSymbol
- Bysykkelstasjoner bruker GraphicsLayer med SimpleMarkerSymbol + TextSymbol

## Git
- **main** branch: produksjon — sanntidsstasjoner + avgangstavler + historiske strømmer
- Repo: https://github.com/birk-maps/oslo-bysykkel-viz
- GitHub Pages: https://birk-maps.github.io/oslo-bysykkel-viz/

## Neste steg
- Flere måneder med historiske data (juni, august) — CSV fra data.urbansharing.com/oslobysykkel.no/trips/v1/{år}/{måned}.csv
- Flere bydeler / holdeplasser i avgangstavlen

## Bruker
GIS-rådgiver, ikke utvikler. Forklar hva kommandoer gjør før du kjører dem.
