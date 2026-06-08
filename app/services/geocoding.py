import httpx
from fastapi import HTTPException

from app.config import settings

_GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
_AUTOCOMPLETE_URL = "https://maps.googleapis.com/maps/api/place/autocomplete/json"


async def geocode_address(address: str) -> dict:
    """Geocode a German address via Google Geocoding API.

    Returns the first result dict with keys: lat, lng, formatted_address,
    address_components.
    """
    params = {
        "address": address,
        "region": "de",
        "key": settings.google_api_key,
    }
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(_GEOCODE_URL, params=params)

    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail="Geocoding service unavailable.")

    data = resp.json()
    status = data.get("status")

    if status == "ZERO_RESULTS":
        raise HTTPException(status_code=404, detail="Address could not be found.")
    if status != "OK":
        raise HTTPException(status_code=502, detail="Geocoding service error.")

    result = data["results"][0]
    location = result["geometry"]["location"]

    return {
        "lat": location["lat"],
        "lng": location["lng"],
        "formatted_address": result["formatted_address"],
        "address_components": result["address_components"],
    }


async def autocomplete_address(input_text: str) -> list[dict]:
    """Return address suggestions for the given input via Google Places Autocomplete."""
    params = {
        "input": input_text,
        "types": "address",
        "components": "country:de",
        "key": settings.google_api_key,
    }
    async with httpx.AsyncClient(timeout=5) as client:
        resp = await client.get(_AUTOCOMPLETE_URL, params=params)

    if resp.status_code != 200:
        return []

    data = resp.json()
    if data.get("status") not in ("OK", "ZERO_RESULTS"):
        return []

    return [
        {"description": p["description"], "place_id": p["place_id"]}
        for p in data.get("predictions", [])
    ]
