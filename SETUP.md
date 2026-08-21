# SatVision — MVP Setup

A working, end-to-end **Map Viewer + Land-Cover classification** MVP, assembled from the
SIH-22-Kyogre subprojects. It wires the React frontend to a Flask backend that fetches
satellite imagery, runs a land-cover segmentation/classification pipeline, and returns an
overlay the map displays.

> This repo originally had **no** `requirements.txt`, **no** committed model weights, a
> frontend that used hardcoded mocks, and a backend with dev-specific hardcoded paths.
> Those gaps are bridged below so the system runs out of the box.

---

## What works in this MVP

- **Frontend** (`SatVision_MapViewer-Frontend-main`): a Mapbox satellite map. Click a
  preset/city → **Annotate** → it calls the backend, receives a base64 overlay image, draws
  it on the map, and shows the predicted land-cover class.
- **Backend** (`SatVision_MapViewer-Backend-main`): Flask + flask-restful REST API.
  - `GET  /api/hello` — health check.
  - `POST /api/classify/<clf_name>` — classify a base64 image → `{class, class_name}`.
  - `POST /api/fetch` — body `{"bbox":[min_lng,min_lat,max_lng,max_lat]}` → fetches a
    satellite image, builds a land-cover mask via the patchify+classify pipeline, and returns
    a blended overlay + mask as base64 PNG.
- **Live data**: the fetcher (`api/process/fetcher/provider.py`) tries **Planet Labs** first
  (credentials below), then the legacy **Sentinel-Hub** path, and finally a **deterministic
  synthetic image** so the demo always renders even with no network/credentials.
- **Classifier**: pluggable. If real weight files exist under
  `api/assets/pickles/`, they are loaded lazily; otherwise a deterministic **stub** returns a
  class so the full pipeline runs without gigabytes of weights.

---

## Prerequisites

- **Python 3.10** (the system default 3.14 fails to build `opencv-python`/`scikit-image`;
  use 3.10).
- **Node.js 18+** and npm.
- (Optional, for live imagery) Planet Labs or Sentinel-Hub OAuth credentials.

### Credentials

Planet creds go in `SatVision_MapViewer-Backend-main/api/process/fetcher/provider.py`
(`PLANET_CLIENT_ID` / `PLANET_API_KEY`) or via env vars `PLANET_CLIENT_ID` /
`PLANET_API_KEY`. Sentinel-Hub creds go in
`api/process/fetcher/.client_satvision-test/.id` and `.secret`.

---

## Backend setup

```bash
cd SatVision_MapViewer-Backend-main
python3.10 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python mapviewer.py            # serves http://localhost:5000
```

Verify:

```bash
curl http://localhost:5000/api/hello
# => {"message": "Hello World"}
```

## Frontend setup

```bash
cd SatVision_MapViewer-Frontend-main
npm install
npm start                     # http://localhost:3000
```

The frontend calls `http://localhost:5000` (see `BACKEND` in `src/MapInterface.js`); CORS is
enabled on the backend so the cross-port call works.

---

## Plugging in real models later

Drop weight artifacts into `api/assets/pickles/` and map the name in
`api/process/classifier.py` (`classifier_mapping`). Heavy DL libraries
(`tensorflow`/`keras`/`torch`/`timm`) are imported **lazily** only when a real model is
loaded, so the stub path stays lightweight.

---

## Known limitations / next steps

- Live **Planet** fetch uses a best-effort OAuth2 + Data API quick-search flow; your plan's
  exact endpoint (e.g. `insights.planet.com`) or asset types may need tweaking.
- The segmentation mask uses a 2-class grouping (`parent_class_map`) over the 10 EuroSAT
  classes — a stub classifier only.
- Backend runs the Flask dev server (not production-hardened).
