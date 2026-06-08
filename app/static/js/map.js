/* global L */

const SolarMap = (() => {
  // Center on Germany
  const GERMANY_CENTER = [51.1657, 10.4515];
  const INITIAL_ZOOM = 6;
  const BUILDING_ZOOM = 19;

  let map;
  let panelLayer;
  let areaLayer;
  let hpAreaLayer; // always visible when HP panels are allocated
  let marker;
  let showPanels = true;

  // Stored rendering state for re-renders
  let storedPanels = [];
  let storedRoofSegments = [];
  let storedPanelWidth = 0;
  let storedPanelHeight = 0;
  let hpCount = 0;
  let lastHpSet = new Set();

  function init() {
    map = L.map("map").setView(GERMANY_CENTER, INITIAL_ZOOM);

    // OpenStreetMap tiles
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 21,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    panelLayer = L.layerGroup().addTo(map);
    areaLayer = L.layerGroup();
    hpAreaLayer = L.layerGroup().addTo(map);
  }

  function panTo(lat, lng) {
    if (marker) map.removeLayer(marker);
    marker = L.marker([lat, lng]).addTo(map);
    map.setView([lat, lng], BUILDING_ZOOM);
  }

  /**
   * Draw solar panels on the map.
   *
   * @param {Array} panels - panel objects from the API
   * @param {Array} roofSegments - roof segment objects (for azimuth)
   * @param {number} panelWidth - meters
   * @param {number} panelHeight - meters
   */
  function renderPanels(panels, roofSegments, panelWidth, panelHeight) {
    storedPanels = panels;
    storedRoofSegments = roofSegments;
    storedPanelWidth = panelWidth;
    storedPanelHeight = panelHeight;
    hpCount = 0;
    _render();
  }

  function setHpPanels(count) {
    hpCount = count;
    if (storedPanels.length) _render();
  }

  function _render() {
    panelLayer.clearLayers();
    areaLayer.clearLayers();
    hpAreaLayer.clearLayers();

    const panels = storedPanels;
    if (!panels.length) return;

    const dominantAzimuth = getDominantAzimuth(panels, storedRoofSegments);
    const hpSet = _allocateHpPanels(panels, hpCount);
    lastHpSet = hpSet;

    // Only draw rectangles for regular (non-HP) panels
    const regularPanels = panels.filter((_, i) => !hpSet.has(i));
    const energies = regularPanels.map((p) => p.yearly_energy_dc_kwh);
    const minE = energies.length ? Math.min(...energies) : 0;
    const maxE = energies.length ? Math.max(...energies) : 0;

    panels.forEach((panel, idx) => {
      if (hpSet.has(idx)) return; // skip HP panels — shown as area instead

      const lat = panel.center_lat;
      const lng = panel.center_lng;
      const isLandscape = panel.orientation === "LANDSCAPE";
      const w = isLandscape ? storedPanelWidth : storedPanelHeight;
      const h = isLandscape ? storedPanelHeight : storedPanelWidth;

      const latlngs = _panelCorners(lat, lng, w, h, dominantAzimuth);
      const t = maxE > minE ? (panel.yearly_energy_dc_kwh - minE) / (maxE - minE) : 1;

      L.polygon(latlngs, {
        color: "#333",
        weight: 0.5,
        fillColor: energyColor(t),
        fillOpacity: 0.75,
      })
        .bindTooltip(`Solar: ${panel.yearly_energy_dc_kwh.toFixed(1)} kWh/year`, { sticky: true })
        .addTo(panelLayer);
    });

    // HP area hull — always visible (own layer, not toggled)
    const hpPanels = panels.filter((_, i) => hpSet.has(i));
    if (hpPanels.length >= 3) {
      const pts = hpPanels.map((p) => [p.center_lat, p.center_lng]);
      const hull = convexHull(pts);
      if (hull.length >= 3) {
        const energy = hpPanels.reduce((s, p) => s + p.yearly_energy_dc_kwh, 0);
        L.polygon(hull, {
          color: "#bf360c",
          weight: 2,
          dashArray: "6 4",
          fillColor: "#e65100",
          fillOpacity: 0.3,
        })
          .bindTooltip(`HP PV: ${energy.toFixed(0)} kWh/year`, { sticky: true })
          .addTo(hpAreaLayer);
      }
    }

    // Solar area hull (for area view toggle)
    _buildSolarAreaOverlay(regularPanels);

    applyView();
  }

  function _panelCorners(lat, lng, w, h, azimuth) {
    const hw = w / 2;
    const hh = h / 2;
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const rad = (azimuth * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rotated = corners.map(([x, y]) => [x * cosA - y * sinA, x * sinA + y * cosA]);
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);
    return rotated.map(([dx, dy]) => [lat + dy / mPerDegLat, lng + dx / mPerDegLng]);
  }

  function _buildSolarAreaOverlay(solarPanels) {
    if (solarPanels.length < 3) return;
    const pts = solarPanels.map((p) => [p.center_lat, p.center_lng]);
    const hull = convexHull(pts);
    if (hull.length < 3) return;
    const energy = solarPanels.reduce((s, p) => s + p.yearly_energy_dc_kwh, 0);
    L.polygon(hull, { color: "#1a73e8", weight: 2, fillColor: "#2e7d32", fillOpacity: 0.35 })
      .bindTooltip(`Solar: ${energy.toFixed(0)} kWh/year`, { sticky: true })
      .addTo(areaLayer);
  }

  /** Allocate panels to heat pump via nearest-neighbor growth from a corner panel. */
  function _allocateHpPanels(panels, count) {
    const hpSet = new Set();
    if (count <= 0 || !panels.length) return hpSet;
    if (count >= panels.length) {
      panels.forEach((_, i) => hpSet.add(i));
      return hpSet;
    }

    // Start from the panel farthest from the centroid (a corner panel)
    let cLat = 0, cLng = 0;
    panels.forEach((p) => { cLat += p.center_lat; cLng += p.center_lng; });
    cLat /= panels.length;
    cLng /= panels.length;

    let startIdx = 0;
    let maxDist = -1;
    for (let i = 0; i < panels.length; i++) {
      const d = (panels[i].center_lat - cLat) ** 2 + (panels[i].center_lng - cLng) ** 2;
      if (d > maxDist) { maxDist = d; startIdx = i; }
    }
    hpSet.add(startIdx);

    // Grow by nearest neighbor
    while (hpSet.size < count) {
      let bestDist = Infinity;
      let bestIdx = -1;
      for (let i = 0; i < panels.length; i++) {
        if (hpSet.has(i)) continue;
        for (const j of hpSet) {
          const d = _dist2(panels[i], panels[j]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
      }
      if (bestIdx < 0) break;
      hpSet.add(bestIdx);
    }

    return hpSet;
  }

  function _dist2(a, b) {
    const dlat = a.center_lat - b.center_lat;
    const dlng = a.center_lng - b.center_lng;
    return dlat * dlat + dlng * dlng;
  }

  function toggleView() {
    showPanels = !showPanels;
    applyView();
    return showPanels;
  }

  function applyView() {
    if (showPanels) {
      map.addLayer(panelLayer);
      map.removeLayer(areaLayer);
    } else {
      map.removeLayer(panelLayer);
      map.addLayer(areaLayer);
    }
  }

  /** Compute convex hull of 2D points using Graham scan. */
  function convexHull(points) {
    if (points.length < 3) return points.slice();

    const pts = points.map(([x, y]) => ({ x, y }));

    // Find lowest-then-leftmost point
    let start = 0;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].y < pts[start].y || (pts[i].y === pts[start].y && pts[i].x < pts[start].x)) {
        start = i;
      }
    }
    [pts[0], pts[start]] = [pts[start], pts[0]];
    const origin = pts[0];

    pts.sort((a, b) => {
      if (a === origin) return -1;
      if (b === origin) return 1;
      const angleA = Math.atan2(a.y - origin.y, a.x - origin.x);
      const angleB = Math.atan2(b.y - origin.y, b.x - origin.x);
      return angleA - angleB || dist2(origin, a) - dist2(origin, b);
    });

    const stack = [pts[0], pts[1]];
    for (let i = 2; i < pts.length; i++) {
      while (stack.length > 1 && cross(stack[stack.length - 2], stack[stack.length - 1], pts[i]) <= 0) {
        stack.pop();
      }
      stack.push(pts[i]);
    }

    return stack.map((p) => [p.x, p.y]);
  }

  function cross(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function dist2(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  }

  /**
   * Find the dominant azimuth by picking the segment azimuth that covers
   * the most panels.  Segments whose azimuth is within 5° of each other
   * are grouped together so near-parallel faces count as one direction.
   */
  function getDominantAzimuth(panels, roofSegments) {
    // Count panels per segment azimuth
    const counts = {};
    panels.forEach((p) => {
      const seg = roofSegments[p.segment_index] || {};
      const az = seg.azimuth_degrees || 0;
      counts[az] = (counts[az] || 0) + 1;
    });

    // Group azimuths within 5° of each other
    const azimuths = Object.keys(counts)
      .map(Number)
      .sort((a, b) => counts[b] - counts[a]);

    if (!azimuths.length) return 0;

    let bestAz = azimuths[0];
    let bestCount = 0;

    azimuths.forEach((az) => {
      let groupCount = 0;
      let groupSum = 0;
      let groupN = 0;
      azimuths.forEach((other) => {
        let diff = Math.abs(az - other);
        if (diff > 180) diff = 360 - diff;
        if (diff <= 5) {
          groupCount += counts[other];
          groupSum += other * counts[other];
          groupN += counts[other];
        }
      });
      if (groupCount > bestCount) {
        bestCount = groupCount;
        bestAz = groupSum / groupN;
      }
    });

    return bestAz;
  }

  /** Interpolate from yellow (#f9a825) to green (#2e7d32) */
  function energyColor(t) {
    const r = Math.round(249 + (46 - 249) * t);
    const g = Math.round(168 + (125 - 168) * t);
    const b = Math.round(37 + (50 - 37) * t);
    return `rgb(${r},${g},${b})`;
  }

  function clear() {
    panelLayer.clearLayers();
    areaLayer.clearLayers();
    hpAreaLayer.clearLayers();
    map.removeLayer(areaLayer);
    if (marker) {
      map.removeLayer(marker);
      marker = null;
    }
    showPanels = true;
    storedPanels = [];
    storedRoofSegments = [];
    hpCount = 0;
    lastHpSet = new Set();
    map.setView(GERMANY_CENTER, INITIAL_ZOOM);
  }

  function getHpIndices() {
    return lastHpSet;
  }

  function invalidateSize() {
    map.invalidateSize();
  }

  return { init, panTo, renderPanels, setHpPanels, getHpIndices, clear, toggleView, invalidateSize };
})();
