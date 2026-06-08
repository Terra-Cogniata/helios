from fastapi import APIRouter, Query

from app.schemas.responses import AutocompleteResponse, GeocodeResponse
from app.schemas.requests import GeocodeRequest
from app.services.geocoding import autocomplete_address, geocode_address
from app.services.validation import ensure_germany

router = APIRouter(prefix="/api", tags=["Geocoding"])


@router.get(
    "/autocomplete",
    response_model=AutocompleteResponse,
    summary="Address autocomplete",
    description="Returns address suggestions for a partial query, powered by Google Places.",
)
async def autocomplete(
    q: str = Query(min_length=2, max_length=500, description="Search query (2-500 characters)."),
):
    results = await autocomplete_address(q)
    return AutocompleteResponse(suggestions=results)


@router.post(
    "/geocode",
    response_model=GeocodeResponse,
    summary="Geocode an address",
    description="Geocode a street address and return coordinates. "
    "Only German addresses are accepted; non-German addresses return a 400 error.",
    responses={
        400: {
            "description": "Address is not in Germany or country could not be determined.",
            "content": {
                "application/json": {
                    "examples": {
                        "not_germany": {
                            "summary": "Non-German address",
                            "value": {"detail": "This app only supports German addresses."},
                        },
                        "unknown_country": {
                            "summary": "Country not found",
                            "value": {"detail": "Could not determine the country for this address."},
                        },
                    }
                }
            },
        }
    },
)
async def geocode(req: GeocodeRequest):
    result = await geocode_address(req.address)
    ensure_germany(result["address_components"])
    return GeocodeResponse(
        latitude=result["lat"],
        longitude=result["lng"],
        formatted_address=result["formatted_address"],
    )
