/* global SolarMap */

document.addEventListener("DOMContentLoaded", () => {
  SolarMap.init();

  const form = document.getElementById("address-form");
  const input = document.getElementById("address-input");
  const analyzeBtn = document.getElementById("analyze-btn");
  const clearBtn = document.getElementById("clear-btn");
  const errorEl = document.getElementById("error-msg");
  const spinner = document.getElementById("spinner");
  const results = document.getElementById("results");
  const suggestionsList = document.getElementById("suggestions");
  const controls = document.getElementById("controls");
  const viewToggle = document.getElementById("view-toggle");

  const hpDemand = document.getElementById("hp-demand");
  const hpOverlay = document.getElementById("hp-overlay");
  const hpResults = document.getElementById("hp-results");
  const hpAdvToggle = document.getElementById("hp-adv-toggle");
  const hpAdvanced = document.getElementById("hp-advanced");
  const hpScop = document.getElementById("hp-scop");
  const hpYield = document.getElementById("hp-yield");
  const hpEta = document.getElementById("hp-eta");
  const hpFusable = document.getElementById("hp-fusable");

  let debounceTimer = null;
  let activeIdx = -1;
  let solarData = null;

  // --- autocomplete ---

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const q = input.value.trim();
    if (q.length < 2) {
      hideSuggestions();
      return;
    }
    debounceTimer = setTimeout(() => fetchSuggestions(q), 300);
  });

  input.addEventListener("keydown", (e) => {
    const items = suggestionsList.querySelectorAll("li");
    if (!items.length) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, items.length - 1);
      highlightItem(items);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
      highlightItem(items);
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      selectItem(items[activeIdx]);
    } else if (e.key === "Escape") {
      hideSuggestions();
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".input-wrapper")) {
      hideSuggestions();
    }
  });

  async function fetchSuggestions(q) {
    try {
      const resp = await fetch(`/api/autocomplete?q=${encodeURIComponent(q)}`);
      if (!resp.ok) return;
      const data = await resp.json();
      renderSuggestions(data.suggestions);
    } catch {
      // silently ignore autocomplete errors
    }
  }

  function renderSuggestions(suggestions) {
    suggestionsList.innerHTML = "";
    activeIdx = -1;
    if (!suggestions.length) {
      hideSuggestions();
      return;
    }
    suggestions.forEach((s) => {
      const li = document.createElement("li");
      li.textContent = s.description;
      li.addEventListener("click", () => selectItem(li));
      suggestionsList.appendChild(li);
    });
    suggestionsList.classList.remove("hidden");
  }

  function selectItem(li) {
    input.value = li.textContent;
    hideSuggestions();
  }

  function highlightItem(items) {
    items.forEach((it, i) => it.classList.toggle("active", i === activeIdx));
  }

  function hideSuggestions() {
    suggestionsList.classList.add("hidden");
    suggestionsList.innerHTML = "";
    activeIdx = -1;
  }

  // --- solar analysis ---

  async function analyzeSolar(lat, lng, addressCoords) {
    hideError();
    hideResults();
    showSpinner();
    setFormDisabled(true);

    try {
      SolarMap.panTo(lat, lng);

      const body = { latitude: lat, longitude: lng };
      if (addressCoords) {
        body.address_latitude = addressCoords.lat;
        body.address_longitude = addressCoords.lng;
      }
      const solar = await apiPost("/api/solar/analyze", body);

      solarData = solar;
      SolarMap.renderPanels(
        solar.panels,
        solar.roof_segments,
        solar.panel_width_meters,
        solar.panel_height_meters
      );
      showResults(solar);
      clearBtn.classList.remove("hidden");
      showControls();
      viewToggle.textContent = "Show area";
      calcHP();
    } catch (err) {
      showError(err.message);
    } finally {
      hideSpinner();
      setFormDisabled(false);
    }
  }

  // --- form submission ---

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const address = input.value.trim();
    if (!address) return;

    hideSuggestions();
    hideError();
    showSpinner();
    setFormDisabled(true);

    try {
      const geo = await apiPost("/api/geocode", { address });
      await analyzeSolar(geo.latitude, geo.longitude, {
        lat: geo.latitude,
        lng: geo.longitude,
      });
    } catch (err) {
      showError(err.message);
      hideSpinner();
      setFormDisabled(false);
    }
  });

  viewToggle.addEventListener("click", () => {
    const isPanels = SolarMap.toggleView();
    viewToggle.textContent = isPanels ? "Show area" : "Show panels";
  });

  clearBtn.addEventListener("click", () => {
    input.value = "";
    hpDemand.value = "";
    hpOverlay.checked = false;
    hpResults.classList.add("hidden");
    lastHpPanelCount = 0;
    solarData = null;
    hideError();
    hideResults();
    clearBtn.classList.add("hidden");
    hideControls();
    SolarMap.clear();
  });

  // --- helpers ---

  async function apiPost(url, body) {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.detail || "Something went wrong.");
    }
    return data;
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove("hidden");
  }

  function hideError() {
    errorEl.classList.add("hidden");
  }

  function showSpinner() {
    spinner.classList.remove("hidden");
  }

  function hideSpinner() {
    spinner.classList.add("hidden");
  }

  function setFormDisabled(disabled) {
    input.disabled = disabled;
    analyzeBtn.disabled = disabled;
  }

  function showResults(solar) {
    document.getElementById("stat-panels").textContent = solar.max_panels;
    document.getElementById("stat-area").textContent =
      solar.max_array_area_m2.toFixed(1) + " m\u00B2";
    document.getElementById("stat-energy").textContent =
      Number(solar.total_yearly_energy_dc_kwh.toFixed(0)).toLocaleString() + " kWh";
    document.getElementById("stat-sunshine").textContent =
      Number(solar.max_sunshine_hours_per_year.toFixed(0)).toLocaleString() + " h/year";
    document.getElementById("stat-cost").textContent = formatEur(solar.installation_cost_eur);
    document.getElementById("stat-payback").textContent =
      solar.payback_years != null ? solar.payback_years.toFixed(1) + " yr" : "N/A";
    document.getElementById("stat-savings1").textContent = formatEur(solar.savings_year1_eur);
    document.getElementById("stat-savings-life").textContent = formatEur(solar.savings_lifetime_eur);
    results.classList.remove("hidden");
  }

  function formatEur(value) {
    if (value == null) return "N/A";
    return Number(value.toFixed(0)).toLocaleString() + " \u20AC";
  }

  function hideResults() {
    results.classList.add("hidden");
  }

  function showControls() {
    controls.classList.add("visible");
    controls.addEventListener("transitionend", () => SolarMap.invalidateSize(), { once: true });
  }

  function hideControls() {
    controls.classList.remove("visible");
    controls.addEventListener("transitionend", () => SolarMap.invalidateSize(), { once: true });
  }

  // --- heat pump PV estimator ---

  hpDemand.addEventListener("input", calcHP);
  hpScop.addEventListener("input", calcHP);
  hpYield.addEventListener("input", calcHP);
  hpEta.addEventListener("input", calcHP);
  hpFusable.addEventListener("input", calcHP);
  hpOverlay.addEventListener("change", syncHpOverlay);

  hpAdvToggle.addEventListener("click", () => {
    hpAdvanced.classList.toggle("hidden");
    hpAdvToggle.textContent = hpAdvanced.classList.contains("hidden") ? "Advanced" : "Hide advanced";
  });

  let lastHpPanelCount = 0;

  function calcHP() {
    const q = parseFloat(hpDemand.value);
    if (!q || q <= 0) {
      hpResults.classList.add("hidden");
      lastHpPanelCount = 0;
      syncHpOverlay();
      return;
    }
    const scop = parseFloat(hpScop.value) || 3.2;
    const yPv = parseFloat(hpYield.value) || 1025;
    const eta = parseFloat(hpEta.value) || 0.20;
    const fUsable = parseFloat(hpFusable.value) || 0.75;

    const eHp = q / scop;
    const pPv = eHp / yPv;
    const aModules = pPv / eta;
    const aRoof = aModules / fUsable;

    document.getElementById("hp-elec").textContent =
      Number(eHp.toFixed(0)).toLocaleString() + " kWh/yr";
    document.getElementById("hp-pv-kwp").textContent =
      pPv.toFixed(2) + " kWp";
    document.getElementById("hp-mod-area").textContent =
      aModules.toFixed(1) + " m\u00B2";
    document.getElementById("hp-roof-area").textContent =
      aRoof.toFixed(1) + " m\u00B2";

    hpResults.classList.remove("hidden");

    if (solarData) {
      const panelKwp = (solarData.panel_capacity_watts || 400) / 1000;
      lastHpPanelCount = Math.min(
        Math.ceil(pPv / panelKwp),
        solarData.panels.length
      );
    } else {
      lastHpPanelCount = 0;
    }
    syncHpOverlay();
  }

  function syncHpOverlay() {
    if (!solarData) return;
    SolarMap.setHpPanels(hpOverlay.checked ? lastHpPanelCount : 0);
    updateSolarStats();
  }

  // --- adjust solar stats for HP allocation ---

  const _FIN = {
    costPerKwp: 1400,
    elecPrice: 0.37,
    feedIn: 0.08,
    selfConsume: 0.30,
    dcAcDerate: 0.85,
    degrad: 0.995,
    costUp: 1.022,
    discount: 1.04,
    years: 20,
  };

  function updateSolarStats() {
    if (!solarData) return;
    const hpIndices = SolarMap.getHpIndices();

    if (!hpIndices.size) {
      showResults(solarData);
      return;
    }

    // Remaining solar panels (exclude HP)
    const remaining = solarData.panels.filter((_, i) => !hpIndices.has(i));
    const panelCount = remaining.length;
    const totalEnergy = remaining.reduce((s, p) => s + p.yearly_energy_dc_kwh, 0);
    const keptSegments = new Set(remaining.map((p) => p.segment_index));
    const totalArea = solarData.roof_segments.reduce(
      (s, seg, i) => s + (keptSegments.has(i) ? seg.area_meters2 : 0), 0
    );

    const fin = calcFinancials(panelCount, solarData.panel_capacity_watts, totalEnergy);

    showResults({
      ...solarData,
      max_panels: panelCount,
      max_array_area_m2: totalArea,
      total_yearly_energy_dc_kwh: totalEnergy,
      ...fin,
    });
  }

  function calcFinancials(panelCount, capacityW, yearlyDc) {
    if (!panelCount || !yearlyDc) {
      return { installation_cost_eur: null, payback_years: null, savings_year1_eur: null, savings_lifetime_eur: null };
    }
    const kwp = panelCount * capacityW / 1000;
    const cost = kwp * _FIN.costPerKwp;
    const acKwh = yearlyDc * _FIN.dcAcDerate;
    const savings1 = acKwh * _FIN.selfConsume * _FIN.elecPrice
                   + acKwh * (1 - _FIN.selfConsume) * _FIN.feedIn;

    let lifetime = 0, cumul = 0, payback = null;
    for (let y = 1; y <= _FIN.years; y++) {
      const ac = acKwh * Math.pow(_FIN.degrad, y);
      const ys = ac * _FIN.selfConsume * _FIN.elecPrice * Math.pow(_FIN.costUp, y)
               + ac * (1 - _FIN.selfConsume) * _FIN.feedIn;
      lifetime += ys / Math.pow(_FIN.discount, y);
      cumul += ys;
      if (payback === null && cumul >= cost) payback = y;
    }
    return { installation_cost_eur: cost, payback_years: payback, savings_year1_eur: savings1, savings_lifetime_eur: lifetime };
  }
});
