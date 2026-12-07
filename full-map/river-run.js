// Draw each beat on its preassigned NVE centreline stretches. Filtering never extends a beat into its neighbours.
(() => {
  const toggle = document.getElementById('riverRunToggle');
  const caption = document.getElementById('riverRunScale');
  const slider = document.getElementById('riverYear');
  const control = document.getElementById('riverYearControl');
  const output = document.getElementById('riverYearLabel');
  let layer, year = 0, annual = new Map(), years = [], annualValues = [];
  function refresh() {
    if (toggle.checked) {
      annual = new Map();
      const opts = Array.from(document.getElementById('yearSelect').options);
      const selection = getMultiValues('yearSelect');
      years = opts.map(o => Number(o.value)).filter(y => y > 0 && (selection.includes('ALL') || selection.includes(String(y)))).sort((a,b) => a-b);
      for (const row of latestFiltered) {
        if (!namsenReaches[row.beat_name]) continue;
        const season = Number(row.Year);
        if (!annual.has(season)) annual.set(season, new Map());
        const beats = annual.get(season);
        const count = beats.get(row.beat_name) || {beat:row.beat_name, count:0, weight:0, maxWeight:0};
        const kg = Number(row.weight) || 0;
        count.count++; count.weight += kg; count.maxWeight = Math.max(count.maxWeight, kg);
        beats.set(count.beat, count);
      }
      annualValues = Array.from(annual.values()).flatMap(beats => Array.from(beats.values(), row => metricValue(row, selectedHeatMetric())));
      if (!years.includes(year)) year = 0;
      slider.max = years.length; slider.value = year ? years.indexOf(year)+1 : 0;
    }
    render();
  }
  function render() {
    if (!mapInstance) return;
    if (layer) layer.remove();
    layer = null;
    document.body.classList.toggle('riverRunActive', toggle.checked);
    control.hidden = !toggle.checked;
    window.riverRunBounds = toggle.checked ? () => layer ? layer.getLayers().map(line => line.getBounds()) : [] : null;
    document.dispatchEvent(new Event('namsen:river-view'));
    if (!toggle.checked) return;
    document.querySelector('.tackleBar').after(control);
    output.textContent = year || (getMultiValues('yearSelect').includes('ALL') ? 'All years' : 'Selected years');
    slider.setAttribute('aria-valuetext', output.textContent);
    const metric = selectedHeatMetric();
    const rows = year ? Array.from(annual.get(year)?.values() || []) : latestBeatRows.filter(row => namsenReaches[row.beat]);
    if (!rows.length) {
      caption.textContent = 'No main-river reaches match these filters.';
      return;
    }
    const values = rows.map(row => metricValue(row, metric));
    const scale = year ? annualValues : values;
    const low = Math.min(...scale), high = Math.max(...scale);
    const palette = ['#3182bd','#29b6b4','#f2d264','#ef963b','#d84438'];
    const endpoints = metricDisplay(low, metric) + ' – ' + metricDisplay(high, metric);
    caption.textContent = getMetricLabel(metric) + ' · ' + endpoints + ' · ' + rows.length + ' mapped beats' + (year ? ' · Shared annual scale' : '');
    layer = L.layerGroup().addTo(mapInstance);
    rows.forEach((row, index) => {
      const fraction = high === low ? 0.5 : (values[index] - low) / (high - low);
      const colour = palette[Math.round(fraction * (palette.length - 1))];
      const line = L.polyline(namsenReaches[row.beat], {color:colour, weight:9, opacity:.95, className:'riverRunReach'}).addTo(layer);
      const label = document.createElement('span');
      label.textContent = row.beat + ' · ' + metricDisplay(values[index], metric);
      line.bindTooltip(label).on('click', () => openSidebar(row.beat, year));
    });
    document.dispatchEvent(new Event('namsen:river-view'));
  }
  slider.addEventListener('input', () => { year = years[Number(slider.value)-1] || 0; render(); });
  toggle.addEventListener('change', refresh);
  document.addEventListener('namsen:filters-applied', refresh);
})();
