from pydantic import BaseModel, Field


class GeocodeRequest(BaseModel):
    address: str = Field(
        min_length=3,
        max_length=500,
        description="Full or partial street address to geocode.",
        examples=["Alexanderplatz 1, Berlin"],
    )

    model_config = {"json_schema_extra": {"examples": [{"address": "Alexanderplatz 1, Berlin"}]}}


class AutocompleteQuery(BaseModel):
    q: str = Field(min_length=2, max_length=500)


class SolarAnalyzeRequest(BaseModel):
    latitude: float = Field(
        ge=-90,
        le=90,
        description="Building latitude.",
        examples=[52.5219],
    )
    longitude: float = Field(
        ge=-180,
        le=180,
        description="Building longitude.",
        examples=[13.4132],
    )
    address_latitude: float | None = Field(
        default=None,
        description="Original geocoded latitude. When provided together with address_longitude, "
        "panels from neighboring buildings are filtered out using gap detection.",
        examples=[52.5216],
    )
    address_longitude: float | None = Field(
        default=None,
        description="Original geocoded longitude. When provided together with address_latitude, "
        "panels from neighboring buildings are filtered out using gap detection.",
        examples=[13.4130],
    )

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "latitude": 52.5219,
                    "longitude": 13.4132,
                    "address_latitude": 52.5216,
                    "address_longitude": 13.4130,
                }
            ]
        }
    }
