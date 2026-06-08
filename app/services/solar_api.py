import math

import httpx
from fastapi import HTTPException

from app.config import settings

_SOLAR_URL = "https://solar.googleapis.com/v1/buildingInsights:findClosest"


async def get_building_insights(lat: float, lng: float) -> dict:
    """Fetch solar building insights from Google Solar API.

    Tries MEDIUM quality first, falls back to LOW.
    """
    for quality in ("MEDIUM", "LOW"):
        params = {
            "location.latitude": lat,
            "location.longitude": lng,
            "requiredQuality": quality,
            "key": settings.google_api_key,
        }
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(_SOLAR_URL, params=params)

        if resp.status_code == 200:
            return _extract(resp.json())

        if resp.status_code == 404:
            # Try next quality level
            continue

        if resp.status_code == 400:
            raise HTTPException(
                status_code=404,
                detail="No building detected at this address.",
            )

        raise HTTPException(status_code=502, detail="Solar service unavailable.")

    raise HTTPException(
        status_code=404,
        detail="No solar data available for this building.",
    )


def _extract(data: dict) -> dict:
    sp = data.get("solarPotential", {})

    panels = [
        {
            "center_lat": p["center"]["latitude"],
            "center_lng": p["center"]["longitude"],
            "orientation": p.get("orientation", "LANDSCAPE"),
            "yearly_energy_dc_kwh": p.get("yearlyEnergyDcKwh", 0),
            "segment_index": p.get("segmentIndex", 0),
        }
        for p in sp.get("solarPanels", [])
    ]

    roof_segments = [
        {
            "pitch_degrees": seg.get("pitchDegrees", 0),
            "azimuth_degrees": seg.get("azimuthDegrees", 0),
            "area_meters2": seg.get("stats", {}).get("areaMeters2", 0),
            "panel_count": seg.get("panelsCount", 0),
        }
        for seg in sp.get("roofSegmentStats", [])
    ]

    configs = sp.get("solarPanelConfigs", [])
    total_energy = configs[-1]["yearlyEnergyDcKwh"] if configs else 0

    result = {
        "panels": panels,
        "roof_segments": roof_segments,
        "max_panels": sp.get("maxArrayPanelsCount", 0),
        "max_array_area_m2": sp.get("maxArrayAreaMeters2", 0),
        "max_sunshine_hours_per_year": sp.get("maxSunshineHoursPerYear", 0),
        "total_yearly_energy_dc_kwh": total_energy,
        "panel_capacity_watts": sp.get("panelCapacityWatts", 400),
        "panel_height_meters": sp.get("panelHeightMeters", 1.65),
        "panel_width_meters": sp.get("panelWidthMeters", 0.99),
    }
    return {**result, **calculate_financials(result)}


# German market parameters for cost calculation
_INSTALL_COST_EUR_PER_KWP = 1_400
_ELECTRICITY_PRICE_EUR_KWH = 0.37
_FEED_IN_TARIFF_EUR_KWH = 0.08
_SELF_CONSUMPTION_RATIO = 0.30
_DC_TO_AC_DERATE = 0.85
_EFFICIENCY_DEPRECIATION = 0.995  # 0.5% annual panel degradation
_COST_INCREASE_FACTOR = 1.022  # annual electricity price rise
_DISCOUNT_RATE = 1.04
_LIFESPAN_YEARS = 20


def calculate_financials(result: dict) -> dict:
    """Compute installation cost and savings using German parameters."""
    panel_count = result.get("max_panels", 0)
    capacity_w = result.get("panel_capacity_watts", 400)
    yearly_dc = result.get("total_yearly_energy_dc_kwh", 0)

    if panel_count == 0 or yearly_dc == 0:
        return {
            "installation_cost_eur": None,
            "payback_years": None,
            "savings_year1_eur": None,
            "savings_lifetime_eur": None,
        }

    system_kwp = panel_count * capacity_w / 1_000
    installation_cost = system_kwp * _INSTALL_COST_EUR_PER_KWP
    initial_ac_kwh = yearly_dc * _DC_TO_AC_DERATE

    # Year 1 savings
    self_consumed = initial_ac_kwh * _SELF_CONSUMPTION_RATIO
    exported = initial_ac_kwh * (1 - _SELF_CONSUMPTION_RATIO)
    savings_year1 = (
        self_consumed * _ELECTRICITY_PRICE_EUR_KWH
        + exported * _FEED_IN_TARIFF_EUR_KWH
    )

    # Lifetime savings (discounted) and payback year (undiscounted)
    lifetime_savings = 0.0
    cumulative_undiscounted = 0.0
    payback_years = None

    for year in range(1, _LIFESPAN_YEARS + 1):
        degraded_ac = initial_ac_kwh * (_EFFICIENCY_DEPRECIATION ** year)
        sc = degraded_ac * _SELF_CONSUMPTION_RATIO
        ex = degraded_ac * (1 - _SELF_CONSUMPTION_RATIO)
        year_savings = (
            sc * _ELECTRICITY_PRICE_EUR_KWH * (_COST_INCREASE_FACTOR ** year)
            + ex * _FEED_IN_TARIFF_EUR_KWH
        )
        lifetime_savings += year_savings / (_DISCOUNT_RATE ** year)
        cumulative_undiscounted += year_savings
        if payback_years is None and cumulative_undiscounted >= installation_cost:
            payback_years = float(year)

    return {
        "installation_cost_eur": installation_cost,
        "payback_years": payback_years,
        "savings_year1_eur": savings_year1,
        "savings_lifetime_eur": lifetime_savings,
    }


_FALLBACK_RADIUS = 10.0  # metres — conservative default when no gap is found


def filter_by_address(result: dict, addr_lat: float, addr_lng: float) -> dict:
    """Keep only panels near the geocoded address point.

    Uses gap detection on per-panel distances: sorts panels by distance to the
    address point, finds the largest natural gap in the distance sequence, and
    cuts there.  Falls back to a fixed radius when no significant gap exists.
    """
    panels = result["panels"]
    if len(panels) <= 1:
        return result

    # Compute distance from every panel to the geocoded address
    panel_dists = sorted(
        ((_distance_meters(addr_lat, addr_lng, p["center_lat"], p["center_lng"]), p)
         for p in panels),
        key=lambda t: t[0],
    )

    cutoff = _find_gap_cutoff([d for d, _ in panel_dists])

    filtered_panels = [p for d, p in panel_dists if d <= cutoff]

    # Recalculate stats for the filtered set
    kept_segments = {p["segment_index"] for p in filtered_panels}
    total_energy = sum(p["yearly_energy_dc_kwh"] for p in filtered_panels)
    total_area = sum(
        result["roof_segments"][i]["area_meters2"]
        for i in kept_segments
        if i < len(result["roof_segments"])
    )

    filtered = {
        **result,
        "panels": filtered_panels,
        "max_panels": len(filtered_panels),
        "max_array_area_m2": total_area,
        "total_yearly_energy_dc_kwh": total_energy,
    }
    return {**filtered, **calculate_financials(filtered)}


def _find_gap_cutoff(sorted_dists: list[float]) -> float:
    """Find a distance cutoff by detecting the largest gap between consecutive
    panel distances.

    If the biggest gap is at least 2× the median spacing before it, cut there.
    Otherwise fall back to a fixed radius from the closest panel.
    """
    if len(sorted_dists) <= 1:
        return sorted_dists[0] + _FALLBACK_RADIUS if sorted_dists else _FALLBACK_RADIUS

    gaps: list[tuple[float, int]] = []  # (gap_size, index)
    for i in range(1, len(sorted_dists)):
        gaps.append((sorted_dists[i] - sorted_dists[i - 1], i))

    max_gap, max_idx = max(gaps, key=lambda t: t[0])

    # Median of gaps *before* the largest one to judge significance
    prior_gaps = [g for g, idx in gaps if idx < max_idx]
    if prior_gaps:
        median_prior = sorted(prior_gaps)[len(prior_gaps) // 2]
    else:
        median_prior = 0.0

    if max_gap >= max(2.0, median_prior * 2):
        # Significant gap found — cut just before it
        return sorted_dists[max_idx - 1] + max_gap * 0.1  # small margin
    else:
        # No clear gap — use fallback radius from closest panel
        return sorted_dists[0] + _FALLBACK_RADIUS


def _distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Approximate distance in metres between two nearby points."""
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    cos_lat = math.cos(math.radians((lat1 + lat2) / 2))
    return math.sqrt(d_lat**2 + (d_lng * cos_lat) ** 2) * 6_371_000
