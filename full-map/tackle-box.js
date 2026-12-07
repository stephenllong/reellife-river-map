// Keep the existing map controls and their listeners. Park inactive panels out of view.
(() => {
  const byId = id => document.getElementById(id);
  const tools = [
    ['Explore', 'Filter catches', ['filterBox'], 'filters'],
    ['Explore', 'Best Beat Finder', ['matchPanel'], 'finder'],
    ['Compare', 'Top beats', ['rankPanel'], 'topbeats'],
    ['Compare', 'Trophy Board', ['trophyPanel'], 'trophy'],
    ['Compare', 'River summary', ['kpiBar']],
    ['Season', 'Season health', ['seasonHealthPanel'], 'health'],
    ['Season', 'Beat season flow', ['selectedBeatChartPanel']],
    ['Map', 'Marker and heatmap guide', ['markerLegend', 'legend']],
    ['Map', 'River-run heatmap', ['riverRunPanel']]
  ];
  const narrow = matchMedia('(max-width: 768px)');
  const box = document.createElement('aside');
  box.id = 'tackleBox';
  box.setAttribute('aria-label', 'Map tools');
  box.innerHTML = `
    <div class="tackleBar"><button type="button" id="tackleToggle" aria-controls="tackleTray" aria-expanded="false"><i aria-hidden="true"></i>Tackle box</button><button type="button" id="activeFilterChip" hidden></button></div>
    <section id="tackleTray" hidden aria-labelledby="tackleTitle">
      <header><button type="button" id="tackleBack" aria-label="All tackle box tools">← Tools</button><h2 id="tackleTitle">Tackle box</h2><button type="button" id="tackleClose" aria-label="Close tackle box">×</button></header>
      <div id="tackleMenu"></div><div id="tackleContent" hidden></div>
    </section><div id="tackleStore" hidden></div>`;
  document.body.append(box);
  const store = byId('tackleStore'), tray = byId('tackleTray'), menu = byId('tackleMenu');
  const content = byId('tackleContent'), toggle = byId('tackleToggle'), back = byId('tackleBack');
  let previousButton;
  for (const id of [...tools.flatMap(tool => tool[2]), 'mobileNav', 'mobileSheet']) store.append(byId(id));
  document.documentElement.classList.add('tackleReady');
  function resetTool() {
    if (content.contains(byId('mobileSheet'))) byId('mobileSheetClose').click();
    while (content.firstChild) store.append(content.firstChild);
    content.hidden = true;
    menu.hidden = false;
    back.hidden = true;
    tray.classList.remove('wide');
    byId('tackleTitle').textContent = 'Tackle box';
  }
  function close() {
    resetTool(); tray.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus();
  }
  function openTool(tool, button) {
    const [, title, ids, mobile] = tool;
    previousButton = button;
    menu.hidden = true; content.hidden = false; back.hidden = false;
    byId('tackleTitle').textContent = title;
    tray.classList.toggle('wide', ids.includes('seasonHealthPanel') || ids.includes('selectedBeatChartPanel'));
    if (mobile && narrow.matches) {
      content.append(byId('mobileSheet'));
      byId('mobileNav').querySelector('[data-mobile-panel="'+mobile+'"]').click();
    } else {
      for (const id of ids) {
        const panel = byId(id);
        panel.classList.remove('min','minimized','v29Minimized','dashMin','uiMinV39');
        content.append(panel);
      }
    }
    content.scrollTop = 0; back.focus();
  }
  let group, grid;
  for (const tool of tools) {
    if (group !== tool[0]) {
      group = tool[0];
      const heading = document.createElement('h3'); heading.textContent = group;
      grid = document.createElement('div'); menu.append(heading, grid);
    }
    const button = document.createElement('button'); button.type = 'button';
    button.textContent = tool[1]; button.onclick = () => openTool(tool, button); grid.append(button);
  }
  resetTool();
  toggle.onclick = () => {
    if (!tray.hidden) return close();
    tray.hidden = false; toggle.setAttribute('aria-expanded','true'); menu.querySelector('button').focus();
  };
  const chip = byId('activeFilterChip');
  const locate = document.createElement('button');
  locate.type = 'button'; locate.id = 'locateMatchingBeats'; locate.hidden = true;
  locate.textContent = 'Show matching beats';
  toggle.parentElement.after(locate);
  function matchingBounds() {
    if (window.riverRunBounds) return window.riverRunBounds();
    return latestBeatRows.map(row => L.latLngBounds([row.lat, row.lon], [row.lat, row.lon]));
  }
  function updateLocate() {
    const bounds = matchingBounds();
    locate.hidden = !bounds.length || bounds.some(b => mapInstance.getBounds().intersects(b));
  }
  document.addEventListener('namsen:filters-applied', () => {
    mapInstance.off('moveend', updateLocate).on('moveend', updateLocate);
    updateLocate();
  });
  document.addEventListener('namsen:river-view', updateLocate);
  locate.onclick = () => {
    const matches = matchingBounds();
    if (!matches.length) return;
    if (!tray.hidden) close();
    const extent = matches.reduce((all, bounds) => all.extend(bounds), L.latLngBounds([]));
    mapInstance.fitBounds(extent, {padding:[32,32], maxZoom:15});
  };
  function updateFilterChip() {
    const active = [];
    for (const [id, label] of [['beatSelect','beats'],['yearSelect','years'],['monthSelect','months'],['fishTypeSelect','species'],['equipmentSelect','methods']]) {
      const opts = Array.from(byId(id).selectedOptions);
      if (opts.length && !opts.some(o => o.value === 'ALL')) active.push(opts.length === 1 ? opts[0].textContent.trim() : opts.length + ' ' + label);
    }
    const boat = byId('boatSelect').value;
    if (boat && boat !== 'ALL') active.push(boat === 'Yes' ? 'Boat' : 'No boat');
    for (const [id,label] of [['minWeight','Min kg'],['maxWeight','Max kg'],['minFlow','Min m³/s'],['maxFlow','Max m³/s']]) {
      if (byId(id).value !== '') active.push(label + ' ' + byId(id).value);
    }
    chip.hidden = !active.length;
    chip.title = active.join(' · ');
    chip.setAttribute('aria-label', 'Edit filters: ' + chip.title);
    chip.textContent = active.slice(0,2).join(' · ') + (active.length > 2 ? ' +' + (active.length - 2) : '');
  }
  document.addEventListener('namsen:filters-applied', updateFilterChip);
  chip.onclick = () => {
    if (tray.hidden) toggle.click(); else resetTool();
    menu.querySelector('button').click();
  };
  back.onclick = () => { resetTool(); previousButton.focus(); };
  byId('tackleClose').onclick = close;
  // Existing mobile Apply/Reset handlers can dismiss their sheet.
  new MutationObserver(() => {
    const sheet = byId('mobileSheet');
    if (content.contains(sheet) && !sheet.classList.contains('open')) close();
  }).observe(byId('mobileSheet'), {attributes:true, attributeFilter:['class']});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !tray.hidden && !document.querySelector('dialog[open]')) {
      event.stopImmediatePropagation(); close();
    }
  }, true);
  narrow.addEventListener('change', () => { if (!tray.hidden) close(); });
})();
