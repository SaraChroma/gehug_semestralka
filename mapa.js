"use strict";

const byId = (id) => document.getElementById(id);
const format = new Intl.NumberFormat("cs-CZ");
const decimal = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 3 });
const canvas = byId("atlas-map");
const context = canvas.getContext("2d");
const [west, east, south, north] = atlas.bounds;
const giColors = ["#245996", "#5289c2", "#a9c5e1", "#eeeeeb", "#f7ba90", "#e36c51", "#a92230"];
const countColors = ["#eeeeeb", "#d9ebe1", "#a5d5ba", "#60b194", "#34856f", "#205f56", "#113e39"];
const thresholds = [0, 9, 49, 199, 999, 4999];
const countNames = ["0", "1–9", "10–49", "50–199", "200–999", "1 000–4 999", "5 000 a více"];
const legendTitles = {
  counts: "Počet firem na hexagon",
  gi: "Shluky vysokých a nízkých počtů firem",
  density: ["Hustota firem na km² · 2 km", "Hustota firem na km² · 5 km"],
};
const totals = Array(7).fill(0);
const cells = atlas.cells.map(([rings, count, gi, z, p, neighbors]) => {
  const path = new Path2D();
  for (const ring of rings) addRing(path, ring);
  totals[gi + 3]++;
  return { path, count, gi, z, p, neighbors };
});
const outline = new Path2D();
for (const ring of atlas.outline) addRing(outline, ring);
const images = atlas.rasters.map((raster) => {
  const image = new Image();
  image.addEventListener("load", () => draw());
  image.src = "data:image/png;base64," + raster[4];
  return image;
});

let layer = "gi";
let radius = 0;
let selected = null;
let width, height, scale, centerX, centerY, deviceRatio;
let drag;

function addRing(path, ring) {
  path.moveTo(ring[0][0], ring[0][1]);
  for (const [x, y] of ring.slice(1)) path.lineTo(x, y);
  path.closePath();
}

function fit() {
  centerX = (east + west) / 2;
  centerY = (north + south) / 2;
  scale = Math.min(width / (east - west), height / (north - south)) * .88;
  draw();
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const start = width === undefined;
  width = bounds.width;
  height = bounds.height;
  deviceRatio = window.devicePixelRatio || 1;
  canvas.width = width * deviceRatio;
  canvas.height = height * deviceRatio;
  if (start) fit();
  else draw();
}

function draw() {
  if (!scale) return;
  context.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.save();
  context.translate(width / 2, height / 2);
  context.scale(scale, -scale);
  context.translate(-centerX, -centerY);
  context.fillStyle = "#f8f8f6";
  context.fill(outline, "evenodd");
  if (layer === "density") {
    const [x, y, w, h] = atlas.rasters[radius];
    if (images[radius].complete && images[radius].naturalWidth) {
      context.save();
      context.translate(x, y);
      context.scale(1, -1);
      context.drawImage(images[radius], 0, 0, w, h);
      context.restore();
    }
  } else {
    context.lineWidth = .45 / scale;
    context.strokeStyle = "#536d6344";
    for (const cell of cells) {
      const group = thresholds.findIndex((limit) => cell.count <= limit);
      context.fillStyle = layer === "gi" ? giColors[cell.gi + 3] : countColors[group < 0 ? 6 : group];
      context.fill(cell.path, "evenodd");
      context.stroke(cell.path);
    }
  }
  context.lineWidth = 1.15 / scale;
  context.strokeStyle = "#46635c";
  context.stroke(outline);
  if (selected && layer !== "density") {
    context.lineWidth = 2.8 / scale;
    context.strokeStyle = "#122e2b";
    context.stroke(selected.path);
  }
  context.restore();
  context.font = "650 13px system-ui";
  context.textBaseline = "middle";
  for (const [name, x, y] of atlas.towns) {
    const px = width / 2 + (x - centerX) * scale;
    const py = height / 2 - (y - centerY) * scale;
    context.fillStyle = "#233e38";
    context.beginPath();
    context.arc(px, py, 2.5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#fff";
    context.lineWidth = 3;
    context.strokeText(name, px + 6, py - 7);
    context.fillText(name, px + 6, py - 7);
  }
  const interval = [250, 500, 1000, 2000, 5000, 10000, 20000, 50000]
    .find((meters) => meters * scale >= 60) || 50000;
  byId("scale").style.width = interval * scale + "px";
  byId("scale").textContent = interval < 1000 ? interval + " m" : interval / 1000 + " km";
}

function category(gi) {
  if (!gi) return "Statisticky nevýznamné";
  const confidence = [0, 90, 95, 99][Math.abs(gi)];
  return (gi > 0 ? "Hot spot" : "Cold spot") + " · " + confidence + " %";
}

function legendRows(items) {
  return items.map(([name, color, count]) =>
    `<div class="legend-row"><i class="swatch" style="background:${color}"></i>${name}
     <span class="legend-count">${count === undefined ? "" : format.format(count)}</span></div>`,
  ).join("");
}

function refreshPanel() {
  byId("legend-title").textContent =
    layer === "density" ? legendTitles.density[radius] : legendTitles[layer];
  byId("radius").hidden = layer !== "density";
  const legend = byId("legend");
  const details = byId("details");
  if (layer === "density") {
    legend.innerHTML = `<div class="ramp"></div><div class="range"><span>0</span>
      <span>${format.format(Math.round(atlas.maximum))} záznamů/km²</span></div>`;
    details.textContent = "Oba poloměry používají stejnou barevnou stupnici. Každý záznam má váhu 1.";
    return;
  }
  legend.innerHTML = layer === "counts"
    ? legendRows(countNames.map((name, index) => [name, countColors[index]]))
    : legendRows([3, 2, 1, 0, -1, -2, -3].map((gi) => [category(gi), giColors[gi + 3], totals[gi + 3]]));
  if (!selected) {
    details.textContent = "Klikni na hexagon pro podrobnosti.";
    return;
  }
  const p = selected.p < .001 ? "&lt; 0,001" : decimal.format(selected.p);
  details.innerHTML = `<h2>Vybraný hexagon</h2><p><strong>${format.format(selected.count)}</strong> záznamů RES</p>
    <p>${category(selected.gi)}</p><p>z = ${decimal.format(selected.z)} · p před FDR ${p}</p>
    <p>Počet sousedů do 6 km · ${selected.neighbors}</p>`;
}

function zoom(factor, x = width / 2, y = height / 2) {
  const next = Math.min(.25, Math.max(.001, scale * factor));
  centerX += (x - width / 2) * (1 / scale - 1 / next);
  centerY -= (y - height / 2) * (1 / scale - 1 / next);
  scale = next;
  draw();
}

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, event.offsetX, event.offsetY);
}, { passive: false });
canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { x: event.offsetX, y: event.offsetY, centerX, centerY, moved: false };
});
canvas.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const dx = event.offsetX - drag.x;
  const dy = event.offsetY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  centerX = drag.centerX - dx / scale;
  centerY = drag.centerY + dy / scale;
  draw();
});
canvas.addEventListener("pointerup", (event) => {
  if (drag && !drag.moved && layer !== "density") {
    const x = centerX + (event.offsetX - width / 2) / scale;
    const y = centerY - (event.offsetY - height / 2) / scale;
    context.save();
    context.resetTransform();
    selected = cells.find((cell) => context.isPointInPath(cell.path, x, y, "evenodd"));
    context.restore();
    refreshPanel();
    draw();
  }
  drag = null;
});
canvas.addEventListener("pointercancel", () => { drag = null; });
canvas.addEventListener("keydown", (event) => {
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (steps[event.key]) {
    const [x, y] = steps[event.key];
    centerX += x * 40 / scale;
    centerY += y * 40 / scale;
    draw();
  } else if (event.key === "+" || event.key === "=") zoom(1.25);
  else if (event.key === "-") zoom(.8);
  else if (event.key === "Home") fit();
  else return;
  event.preventDefault();
});
byId("plus").addEventListener("click", () => zoom(1.25));
byId("minus").addEventListener("click", () => zoom(.8));
byId("reset").addEventListener("click", fit);
for (const input of document.querySelectorAll('input[type="radio"]')) {
  input.addEventListener("change", () => {
    if (input.name === "layer") layer = input.value;
    else radius = Number(input.value);
    refreshPanel();
    draw();
  });
}
byId("records").textContent = format.format(atlas.moran.zaznamy_v_analyze);
byId("cells").textContent = format.format(cells.length);
byId("hot").textContent = format.format(totals.slice(4).reduce((sum, value) => sum + value, 0));
byId("moran").textContent = decimal.format(atlas.moran.moranovo_I);
refreshPanel();
new ResizeObserver(resize).observe(canvas);
document.querySelector(".method-link").addEventListener("click", () => {
  byId("metodika").open = true;
});
"use strict";

const byId = (id) => document.getElementById(id);
const format = new Intl.NumberFormat("cs-CZ");
const decimal = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 3 });
const canvas = byId("atlas-map");
const context = canvas.getContext("2d");
const [west, east, south, north] = atlas.bounds;
const giColors = ["#245996", "#5289c2", "#a9c5e1", "#eeeeeb", "#f7ba90", "#e36c51", "#a92230"];
const countColors = ["#eeeeeb", "#d9ebe1", "#a5d5ba", "#60b194", "#34856f", "#205f56", "#113e39"];
const thresholds = [0, 9, 49, 199, 999, 4999];
const countNames = ["0", "1–9", "10–49", "50–199", "200–999", "1 000–4 999", "5 000 a více"];
const legendTitles = {
  counts: "Počet firem na hexagon",
  gi: "Shluky vysokých a nízkých počtů firem",
  density: ["Hustota firem na km² · 2 km", "Hustota firem na km² · 5 km"],
};
const totals = Array(7).fill(0);
const cells = atlas.cells.map(([rings, count, gi, z, p, neighbors]) => {
  const path = new Path2D();
  for (const ring of rings) addRing(path, ring);
  totals[gi + 3]++;
  return { path, count, gi, z, p, neighbors };
});
const outline = new Path2D();
for (const ring of atlas.outline) addRing(outline, ring);
const images = atlas.rasters.map((raster) => {
  const image = new Image();
  image.addEventListener("load", () => draw());
  image.src = "data:image/png;base64," + raster[4];
  return image;
});

let layer = "gi";
let radius = 0;
let selected = null;
let width, height, scale, centerX, centerY, deviceRatio;
let drag;

function addRing(path, ring) {
  path.moveTo(ring[0][0], ring[0][1]);
  for (const [x, y] of ring.slice(1)) path.lineTo(x, y);
  path.closePath();
}

function fit() {
  centerX = (east + west) / 2;
  centerY = (north + south) / 2;
  scale = Math.min(width / (east - west), height / (north - south)) * .88;
  draw();
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const start = width === undefined;
  width = bounds.width;
  height = bounds.height;
  deviceRatio = window.devicePixelRatio || 1;
  canvas.width = width * deviceRatio;
  canvas.height = height * deviceRatio;
  if (start) fit();
  else draw();
}

function draw() {
  if (!scale) return;
  context.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.save();
  context.translate(width / 2, height / 2);
  context.scale(scale, -scale);
  context.translate(-centerX, -centerY);
  context.fillStyle = "#f8f8f6";
  context.fill(outline, "evenodd");
  if (layer === "density") {
    const [x, y, w, h] = atlas.rasters[radius];
    if (images[radius].complete && images[radius].naturalWidth) {
      context.save();
      context.translate(x, y);
      context.scale(1, -1);
      context.drawImage(images[radius], 0, 0, w, h);
      context.restore();
    }
  } else {
    context.lineWidth = .45 / scale;
    context.strokeStyle = "#536d6344";
    for (const cell of cells) {
      const group = thresholds.findIndex((limit) => cell.count <= limit);
      context.fillStyle = layer === "gi" ? giColors[cell.gi + 3] : countColors[group < 0 ? 6 : group];
      context.fill(cell.path, "evenodd");
      context.stroke(cell.path);
    }
  }
  context.lineWidth = 1.15 / scale;
  context.strokeStyle = "#46635c";
  context.stroke(outline);
  if (selected && layer !== "density") {
    context.lineWidth = 2.8 / scale;
    context.strokeStyle = "#122e2b";
    context.stroke(selected.path);
  }
  context.restore();
  context.font = "650 13px system-ui";
  context.textBaseline = "middle";
  for (const [name, x, y] of atlas.towns) {
    const px = width / 2 + (x - centerX) * scale;
    const py = height / 2 - (y - centerY) * scale;
    context.fillStyle = "#233e38";
    context.beginPath();
    context.arc(px, py, 2.5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#fff";
    context.lineWidth = 3;
    context.strokeText(name, px + 6, py - 7);
    context.fillText(name, px + 6, py - 7);
  }
  const interval = [250, 500, 1000, 2000, 5000, 10000, 20000, 50000]
    .find((meters) => meters * scale >= 60) || 50000;
  byId("scale").style.width = interval * scale + "px";
  byId("scale").textContent = interval < 1000 ? interval + " m" : interval / 1000 + " km";
}

function category(gi) {
  if (!gi) return "Statisticky nevýznamné";
  const confidence = [0, 90, 95, 99][Math.abs(gi)];
  return (gi > 0 ? "Hot spot" : "Cold spot") + " · " + confidence + " %";
}

function legendRows(items) {
  return items.map(([name, color, count]) =>
    `<div class="legend-row"><i class="swatch" style="background:${color}"></i>${name}
     <span class="legend-count">${count === undefined ? "" : format.format(count)}</span></div>`,
  ).join("");
}

function refreshPanel() {
  byId("legend-title").textContent =
    layer === "density" ? legendTitles.density[radius] : legendTitles[layer];
  byId("radius").hidden = layer !== "density";
  const legend = byId("legend");
  const details = byId("details");
  if (layer === "density") {
    legend.innerHTML = `<div class="ramp"></div><div class="range"><span>0</span>
      <span>${format.format(Math.round(atlas.maximum))} záznamů/km²</span></div>`;
    details.textContent = "Oba poloměry používají stejnou barevnou stupnici. Každý záznam má váhu 1.";
    return;
  }
  legend.innerHTML = layer === "counts"
    ? legendRows(countNames.map((name, index) => [name, countColors[index]]))
    : legendRows([3, 2, 1, 0, -1, -2, -3].map((gi) => [category(gi), giColors[gi + 3], totals[gi + 3]]));
  if (!selected) {
    details.textContent = "Klikni na hexagon pro podrobnosti.";
    return;
  }
  const p = selected.p < .001 ? "&lt; 0,001" : decimal.format(selected.p);
  details.innerHTML = `<h2>Vybraný hexagon</h2><p><strong>${format.format(selected.count)}</strong> záznamů RES</p>
    <p>${category(selected.gi)}</p><p>z = ${decimal.format(selected.z)} · p před FDR ${p}</p>
    <p>Počet sousedů do 6 km · ${selected.neighbors}</p>`;
}

function zoom(factor, x = width / 2, y = height / 2) {
  const next = Math.min(.25, Math.max(.001, scale * factor));
  centerX += (x - width / 2) * (1 / scale - 1 / next);
  centerY -= (y - height / 2) * (1 / scale - 1 / next);
  scale = next;
  draw();
}

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, event.offsetX, event.offsetY);
}, { passive: false });
canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { x: event.offsetX, y: event.offsetY, centerX, centerY, moved: false };
});
canvas.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const dx = event.offsetX - drag.x;
  const dy = event.offsetY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  centerX = drag.centerX - dx / scale;
  centerY = drag.centerY + dy / scale;
  draw();
});
canvas.addEventListener("pointerup", (event) => {
  if (drag && !drag.moved && layer !== "density") {
    const x = centerX + (event.offsetX - width / 2) / scale;
    const y = centerY - (event.offsetY - height / 2) / scale;
    context.save();
    context.resetTransform();
    selected = cells.find((cell) => context.isPointInPath(cell.path, x, y, "evenodd"));
    context.restore();
    refreshPanel();
    draw();
  }
  drag = null;
});
canvas.addEventListener("pointercancel", () => { drag = null; });
canvas.addEventListener("keydown", (event) => {
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (steps[event.key]) {
    const [x, y] = steps[event.key];
    centerX += x * 40 / scale;
    centerY += y * 40 / scale;
    draw();
  } else if (event.key === "+" || event.key === "=") zoom(1.25);
  else if (event.key === "-") zoom(.8);
  else if (event.key === "Home") fit();
  else return;
  event.preventDefault();
});
byId("plus").addEventListener("click", () => zoom(1.25));
byId("minus").addEventListener("click", () => zoom(.8));
byId("reset").addEventListener("click", fit);
for (const input of document.querySelectorAll('input[type="radio"]')) {
  input.addEventListener("change", () => {
    if (input.name === "layer") layer = input.value;
    else radius = Number(input.value);
    refreshPanel();
    draw();
  });
}
byId("records").textContent = format.format(atlas.moran.zaznamy_v_analyze);
byId("cells").textContent = format.format(cells.length);
byId("hot").textContent = format.format(totals.slice(4).reduce((sum, value) => sum + value, 0));
byId("moran").textContent = decimal.format(atlas.moran.moranovo_I);
refreshPanel();
new ResizeObserver(resize).observe(canvas);
document.querySelector(".method-link").addEventListener("click", () => {
  byId("metodika").open = true;
});
