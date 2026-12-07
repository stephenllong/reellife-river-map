// Draw each beat on its preassigned NVE centreline stretches. Filtering never extends a beat into its neighbours.
(() => {
  const toggle = document.getElementById('riverRunToggle');
  const caption = document.getElementById('riverRunScale');
  let layer;
  function render() {
    if (!mapInstance) return;
    if (layer) layer.remove();
    layer = null;
    document.body.classList.toggle('riverRunActive', toggle.checked);
    if (!toggle.checked) return;
    const metric = selectedHeatMetric();
    const rows = latestBeatRows.filter(row => namsenReaches[row.beat]);
    if (!rows.length) {
      caption.textContent = 'No main-river reaches match these filters.';
      return;
    }
    const values = rows.map(row => metricValue(row, metric));
    const low = Math.min(...values), high = Math.max(...values);
    const palette = ['#3182bd','#29b6b4','#f2d264','#ef963b','#d84438'];
    const endpoints = metricDisplay(low, metric) + ' – ' + metricDisplay(high, metric);
    caption.textContent = getMetricLabel(metric) + ' · ' + endpoints + ' · ' + rows.length + ' mapped beats';
    layer = L.layerGroup().addTo(mapInstance);
    rows.forEach((row, index) => {
      const fraction = high === low ? 0.5 : (values[index] - low) / (high - low);
      const colour = palette[Math.round(fraction * (palette.length - 1))];
      const line = L.polyline(namsenReaches[row.beat], {color:colour, weight:9, opacity:.95, className:'riverRunReach'}).addTo(layer);
      const label = document.createElement('span');
      label.textContent = row.beat + ' · ' + metricDisplay(values[index], metric);
      line.bindTooltip(label).on('click', () => openSidebar(row.beat));
    });
  }
  toggle.addEventListener('change', render);
  document.addEventListener('namsen:filters-applied', render);
})();
