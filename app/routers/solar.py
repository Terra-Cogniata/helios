from fastapi import APIRouter

from app.schemas.requests import SolarAnalyzeRequest
from app.schemas.responses import SolarAnalyzeResponse
from app.services.solar_api import filter_by_address, get_building_insights
from app.services.validation import ensure_within_germany_bounds

router = APIRouter(prefix="/api/solar", tags=["Solar"])


@router.post(
    "/analyze",
    response_model=SolarAnalyzeResponse,
    summary="Analyze solar potential",
    description="Fetch solar building insights for a location using the Google Solar API. "
    "Returns panel placements, roof segments, energy estimates, and German-market financials "
    "(1,400 EUR/kWp install cost, 0.37 EUR/kWh electricity, 0.08 EUR/kWh feed-in, "
    "30% self-consumption, 20-year horizon). "
    "Coordinates must be within Germany.",
    responses={
        400: {
            "description": "Coordinates fall outside Germany.",
            "content": {
                "application/json": {
                    "example": {"detail": "Coordinates fall outside Germany."},
                }
            },
        }
    },
)
async def analyze(req: SolarAnalyzeRequest):
    ensure_within_germany_bounds(req.latitude, req.longitude)
    result = await get_building_insights(req.latitude, req.longitude)
    if req.address_latitude is not None and req.address_longitude is not None:
        result = filter_by_address(result, req.address_latitude, req.address_longitude)
    return SolarAnalyzeResponse(**result)
