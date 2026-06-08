from fastapi import HTTPException

# Approximate bounding box for Germany
_DE_LAT_MIN = 47.27
_DE_LAT_MAX = 55.06
_DE_LNG_MIN = 5.87
_DE_LNG_MAX = 15.04


def ensure_germany(address_components: list[dict]) -> None:
    """Raise 400 if the geocoded address is not in Germany."""
    for comp in address_components:
        if "country" in comp.get("types", []):
            if comp.get("short_name") == "DE":
                return
            raise HTTPException(
                status_code=400,
                detail="This app only supports German addresses.",
            )
    raise HTTPException(
        status_code=400,
        detail="Could not determine the country for this address.",
    )


def ensure_within_germany_bounds(lat: float, lng: float) -> None:
    """Loose sanity check that coordinates fall within Germany."""
    if not (_DE_LAT_MIN <= lat <= _DE_LAT_MAX and _DE_LNG_MIN <= lng <= _DE_LNG_MAX):
        raise HTTPException(
            status_code=400,
            detail="Coordinates fall outside Germany.",
        )
