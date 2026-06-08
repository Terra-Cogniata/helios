# Helios

Solar and heat pump roof planner for German buildings. Enter an address, get an interactive map with panel placements, energy estimates, cost savings, and heat pump PV sizing.

## Setup

```bash
cp .env.example .env
# Edit .env and add your Google API key (Geocoding + Solar API enabled)
make install
```

## Run

```bash
# Full app with UI
make run

# API only (no UI, CORS enabled)
make run-api

make stop
```

Open http://localhost:8082 (full app) or use the API directly with `make run-api`.

## Features

- Address autocomplete via Google Places API
- Solar panel placement from Google Solar API with energy color grading
- Toggleable panel / area view
- Cost & savings estimates using German market parameters
- Heat pump PV estimator — enter heating demand, see required roof area and panel allocation on the map
- Adjustable advanced parameters (SCOP, PV yield, module efficiency, usable roof fraction)

## API documentation

Interactive API docs are available at `/docs` (Swagger UI) and `/redoc` when the server is running. The OpenAPI schema is at `/openapi.json`.

## Configuration

Configuration is read from a `.env` file in the project root (copy `.env.example` to start):

| Variable          | Required | Description                                       |
|-------------------|----------|---------------------------------------------------|
| `GOOGLE_API_KEY`  | yes      | Google Cloud API key with Geocoding + Solar APIs   |
| `ALLOWED_ORIGINS` | no       | JSON array of CORS origins, defaults to `["*"]`   |

`ALLOWED_ORIGINS` only matters when running the standalone API (`make run-api`) behind a separate frontend, e.g.:

```
ALLOWED_ORIGINS=["http://localhost:3000"]
```

## Troubleshooting

**Google API errors (403/429)** — Verify `GOOGLE_API_KEY` is set in `.env` and has the Geocoding API + Solar API enabled. Check quotas in the Google Cloud Console.

**"Not a German address" / coordinate validation errors** — The API enforces a Germany bounding box. Coordinates outside Germany are rejected with a 400 error.

**Timeout errors** — The Google Solar API can take several seconds to respond for some addresses; this is expected.

**CORS errors in the browser** — When using `make run-api`, set `ALLOWED_ORIGINS` in `.env` to your frontend's origin. The default `["*"]` works for local development.
