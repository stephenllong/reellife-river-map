// The register, pagination and both downloads share the same filtered, ranked snapshot.
const BeatDetail = (() => {
  const el = id => document.getElementById(id);
  const columns = ['Rank', 'Date', 'Species', 'Weight (kg)', 'Length (cm)', 'Equipment', 'Boat', 'Weather'];
  const pageSize = 20;
  let rows = [], beat = '', page = 0, pdfReady;
  function values(c, index) {
    return [index + 1, c.date, c.__fish || englishName(c.fish_type), c.weight, c.length,
      c.__equipment || englishName(c.equipment), boatLabel(c.boat), c.catch_weather_tags].map(v => v ?? '');
  }
  const viewer = document.createElement('dialog');
  viewer.id = 'catchPhotoViewer';
  viewer.setAttribute('aria-labelledby', 'catchPhotoCaption');
  viewer.innerHTML = '<button type="button" autofocus>Close photo ×</button><img alt=""><p id="catchPhotoCaption"></p>';
  document.body.append(viewer);
  viewer.querySelector('button').onclick = () => viewer.close();
  viewer.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  viewer.addEventListener('close', () => viewer.querySelector('img').removeAttribute('src'));
  function addThumbnail(item, url, caption) {
    if (!/^https?:\/\//i.test(url || '')) return;
    const button = document.createElement('button');
    button.className = 'catchThumbnail';
    button.type = 'button';
    button.setAttribute('aria-label', 'Enlarge photo: ' + caption);
    const thumb = new Image();
    thumb.alt = ''; thumb.loading = 'lazy'; thumb.decoding = 'async';
    thumb.onerror = () => button.remove();
    thumb.src = url;
    button.append(thumb); item.append(button);
    button.onclick = () => {
      const photo = viewer.querySelector('img');
      photo.alt = caption; photo.src = url;
      viewer.querySelector('p').textContent = caption;
      viewer.showModal();
    };
  }
  function draw() {
    const list = el('beatRows');
    list.replaceChildren();
    const start = page * pageSize;
    rows.slice(start, start + pageSize).forEach((catchRow, i) => {
      const item = document.createElement('article');
      const [rank, date, fish, weight, length, gear, boat, weather] = values(catchRow, start + i);
      const title = document.createElement('strong');
      title.textContent = '#' + rank + '   ' + (fish || 'Species unrecorded');
      const size = document.createElement('b');
      size.textContent = weight === '' ? 'Weight unrecorded' : weight + ' kg';
      const meta = document.createElement('p');
      meta.textContent = [date, length !== '' && length + ' cm', gear, boat && 'Boat: ' + boat, weather].filter(Boolean).join(' · ');
      item.append(title, size, meta);
      addThumbnail(item, getImageLink(catchRow), [beat, date, fish, weight !== '' && weight + ' kg'].filter(Boolean).join(' · '));
      const url = getCatchLink(catchRow);
      if (/^https?:\/\//i.test(url || '')) {

        const link = document.createElement('a');
        link.textContent = 'Source'; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        item.append(link);
      }
      list.append(item);
    });
    if (!rows.length) list.textContent = 'No catches match these filters for this beat.';
    el('beatPage').textContent = rows.length ? (start + 1) + '–' + Math.min(start + pageSize, rows.length) + ' of ' + rows.length : '0 catches';
    el('beatPrev').disabled = page === 0;
    el('beatNext').disabled = start + pageSize >= rows.length;
  }
  function changePage(delta) {
    page += delta; draw();
    el('beatRows').scrollIntoView({block:'start'});
  }
  function csvField(value) {
    let text = String(value);
    if (typeof value === 'string' && /^\s*[=+@-]|^[\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  function filename(ext) { return 'Namsen-' + beat.replace(/[^\p{L}\p{N}_-]/gu, '-') + '-catches.' + ext; }
  el('beatCsv').onclick = () => {
    const lines = [columns, ...rows.map(values)].map(row => row.map(csvField).join(','));
    const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = filename('csv'); link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  function script(src) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script'); tag.src = src; tag.onload = resolve; tag.onerror = reject; document.head.append(tag);
    });
  }
  el('beatPdf').onclick = async () => {
    const button = el('beatPdf'); button.disabled = true;
    el('exportStatus').textContent = 'Preparing report…';
    try {
      pdfReady ||= script('vendor/jspdf.umd.min.js').then(() => script('vendor/jspdf.plugin.autotable.min.js')).catch(e => { pdfReady = null; throw e; });
      await pdfReady;
      const doc = new window.jspdf.jsPDF({orientation:'landscape', compress:true});
      doc.setFontSize(18); doc.text('Namsen / ' + beat, 14, 18);
      doc.setFontSize(10); doc.text(el('beatTotals').textContent + ' | ' + el('beatSort').selectedOptions[0].textContent, 14, 26);
      doc.autoTable({startY:32, head:[columns], body:rows.map(values), styles:{fontSize:9}, headStyles:{fillColor:[27,77,65]}, margin:{bottom:16}});
      const pages = doc.getNumberOfPages();
      for(let n=1;n<=pages;n++){ doc.setPage(n); doc.setFontSize(9); doc.text('ReelLife  /  '+beat+'  /  '+n+' of '+pages,14,203); }
      doc.save(filename('pdf')); el('exportStatus').textContent = 'PDF ready.';
    } catch { el('exportStatus').textContent = 'Could not create the PDF. Try again or download the CSV.'; }
    finally { button.disabled = !rows.length; }
  };
  function sortRows() {
    const byDate = el('beatSort').value === 'date';
    rows.sort((a, b) => {
      const weight = (Number(b.weight) || 0) - (Number(a.weight) || 0);
      const date = String(b.date || '').localeCompare(String(a.date || ''));
      return byDate ? date || weight : weight || date;
    });
    page = 0;
    draw();
  }
  el('beatSort').onchange = sortRows;
  el('beatPrev').onclick = () => changePage(-1);
  el('beatNext').onclick = () => changePage(1);
  el('beatClose').onclick = () => el('beatDetail').close();
  return {open(name, filtered, year) {
    beat = name; rows = filtered.slice(); page = 0; el('beatSort').value = 'weight';
    el('beatTitle').textContent = name;
    const kg = rows.reduce((sum,c) => sum + (Number(c.weight) || 0), 0);
    el('beatTotals').textContent = (year ? year + ' · ' : '') + rows.length + ' catches · ' + kg.toFixed(1) + ' kg total' + (rows[0]?.weight != null ? ' · Largest ' + rows[0].weight + ' kg' : '');
    el('beatInsights').open = false;
    el('beatInsightBody').innerHTML = buildSidebarBeatInsightHTML(name, rows) + buildFishingPlannerHTML(name);
    el('beatCsv').disabled = el('beatPdf').disabled = !rows.length; el('exportStatus').textContent = '';
    sortRows(); el('beatDetail').showModal(); el('beatDetail').scrollTop = 0;
  }};
})();
