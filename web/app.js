"use strict";

const byId = id => document.getElementById(id);
const format = new Intl.NumberFormat("en-GB");
const map = L.map("map", {scrollWheelZoom: false});
const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);
const markers = L.layerGroup().addTo(map);

function populate(select, values) {
  for (const value of values) select.add(new Option(value, value));
}

function render(data) {
  const counts = new Map();
  let total = 0;
  for (const [beat, year, species, count] of data.counts) {
    if (byId("season").value && String(year) !== byId("season").value) continue;
    if (byId("species").value && species !== byId("species").value) continue;
    counts.set(beat, (counts.get(beat) || 0) + count);
    total += count;
  }
  byId("total").textContent = format.format(total);
  byId("active").textContent = counts.size;
  markers.clearLayers();
  const list = byId("list");
  list.replaceChildren();
  const beats = data.beats.filter(b => counts.has(b.name)).sort((a, b) =>
    counts.get(b.name) - counts.get(a.name) || a.name.localeCompare(b.name));
  if (!beats.length) list.textContent = "No recorded catches match these filters.";
  for (const beat of beats) {
    const count = counts.get(beat.name);
    const marker = L.circleMarker(beat.position, {
      radius: 5 + 1.3 * Math.log1p(count), color: "#fff", weight: 1.5,
      fillColor: "#1a6657", fillOpacity: 0.85
    }).addTo(markers);
    const popup = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = beat.name;
    popup.append(title, format.format(count) + " recorded catches");
    marker.bindPopup(popup);
    const item = document.createElement("li");
    const button = document.createElement("button");
    const amount = document.createElement("b");
    amount.textContent = format.format(count);
    button.append(beat.name, amount);
    button.addEventListener("click", () => {
      map.setView(beat.position, Math.max(map.getZoom(), 12), {animate: false});
      marker.openPopup();
      if (window.matchMedia("(max-width:740px)").matches) byId("map").scrollIntoView({block:"center"});
    });
    item.append(button);
    list.append(item);
  }
}

async function init() {
  const response = await fetch("namsen.json");
  if (!response.ok) throw new Error("Summary unavailable");
  const data = await response.json();
  populate(byId("season"), [...new Set(data.counts.map(r => r[1]))].sort((a,b) => b-a));
  populate(byId("species"), [...new Set(data.counts.map(r => r[2]))].sort());
  byId("coverage").textContent = "Latest recorded catch · " + data.latestCatch;
  map.fitBounds(data.beats.map(b => b.position), {padding: [16,16]});
  for (const id of ["season", "species"]) byId(id).addEventListener("change", () => render(data));
  render(data);
}
init().catch(() => { byId("coverage").textContent = "Catch data could not be loaded. Refresh to try again."; });
