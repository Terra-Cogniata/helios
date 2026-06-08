from pydantic import BaseModel, Field


class AutocompleteSuggestion(BaseModel):
    description: str = Field(description="Human-readable address suggestion.", examples=["Berlin, Germany"])
    place_id: str = Field(description="Google Places place ID.", examples=["ChIJAVkDPzdOqEcRcDteW0YgIQQ"])


class AutocompleteResponse(BaseModel):
    suggestions: list[AutocompleteSuggestion]

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "suggestions": [
                        {"description": "Berlin, Germany", "place_id": "ChIJAVkDPzdOqEcRcDteW0YgIQQ"},
                    ]
                }
            ]
        }
    }


class GeocodeResponse(BaseModel):
    latitude: float = Field(description="Geocoded latitude.", examples=[52.5219])
    longitude: float = Field(description="Geocoded longitude.", examples=[13.4132])
    formatted_address: str = Field(
        description="Full formatted address returned by Google.",
        examples=["Alexanderplatz 1, 10178 Berlin, Germany"],
    )

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "latitude": 52.5219,
                    "longitude": 13.4132,
                    "formatted_address": "Alexanderplatz 1, 10178 Berlin, Germany",
                }
            ]
        }
    }


class SolarPanel(BaseModel):
    center_lat: float = Field(description="Panel center latitude.")
    center_lng: float = Field(description="Panel center longitude.")
    orientation: str = Field(description="Panel orientation: LANDSCAPE or PORTRAIT.", examples=["LANDSCAPE"])
    yearly_energy_dc_kwh: float = Field(description="Estimated annual DC energy output in kWh.", examples=[285.4])
    segment_index: int = Field(description="Index of the roof segment this panel belongs to.", examples=[0])


class RoofSegment(BaseModel):
    pitch_degrees: float = Field(description="Roof segment pitch in degrees.", examples=[30.0])
    azimuth_degrees: float = Field(description="Roof segment azimuth in degrees (0 = north, 180 = south).", examples=[180.0])
    area_meters2: float = Field(description="Roof segment area in square meters.", examples=[45.2])
    panel_count: int = Field(description="Number of panels that fit on this segment.", examples=[12])


class SolarAnalyzeResponse(BaseModel):
    panels: list[SolarPanel] = Field(description="Individual solar panels with positions and energy estimates.")
    roof_segments: list[RoofSegment] = Field(description="Roof segments with area and panel counts.")
    max_panels: int = Field(description="Maximum number of panels that fit on the roof.", examples=[24])
    max_array_area_m2: float = Field(description="Maximum solar array area in square meters.", examples=[39.6])
    max_sunshine_hours_per_year: float = Field(description="Peak sunshine hours per year at this location.", examples=[1050.0])
    total_yearly_energy_dc_kwh: float = Field(description="Total estimated annual DC energy output in kWh.", examples=[6850.0])
    panel_capacity_watts: float = Field(description="Nominal capacity of each panel in watts.", examples=[400.0])
    panel_height_meters: float = Field(description="Panel height in meters.", examples=[1.879])
    panel_width_meters: float = Field(description="Panel width in meters.", examples=[1.045])
    installation_cost_eur: float | None = Field(
        default=None,
        description="Estimated installation cost in EUR (at 1,400 EUR/kWp).",
        examples=[13440.0],
    )
    payback_years: float | None = Field(
        default=None,
        description="Estimated payback period in years.",
        examples=[8.5],
    )
    savings_year1_eur: float | None = Field(
        default=None,
        description="Estimated first-year savings in EUR.",
        examples=[1580.0],
    )
    savings_lifetime_eur: float | None = Field(
        default=None,
        description="Estimated total savings over 20 years in EUR.",
        examples=[31600.0],
    )
