from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import geocode, solar

api = FastAPI(
    title="Helios API",
    version="0.1.0",
    summary="Solar and heat pump roof planning API for German buildings.",
    description=(
        "Helios provides solar panel placement, energy estimates, and financial projections "
        "for German buildings using the Google Solar API.\n\n"
        "## Typical workflow\n\n"
        "1. **Autocomplete** — `GET /api/autocomplete?q=...` to get address suggestions.\n"
        "2. **Geocode** — `POST /api/geocode` with the selected address to get coordinates.\n"
        "3. **Analyze** — `POST /api/solar/analyze` with the coordinates to get solar insights.\n\n"
        "All endpoints are restricted to German addresses and coordinates."
    ),
)

api.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

api.include_router(geocode.router)
api.include_router(solar.router)
