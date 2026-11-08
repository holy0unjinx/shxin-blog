// A declarative, multi-panel figure. Both the dev preview and the published
// build call this renderer through renderChart; no browser drawing is involved.
import { esc } from "../escape.mjs";
import { parseDelimited, delimiterFor } from "../data.mjs";
import { numberCaption } from "../numbering.mjs";
import { splitCaption } from "../table.mjs";
import { markerSvg, hatchDefs, paint, swatchLine, swatchBox } from "./channels.mjs";
import { axisX, axisY, gridLines, n } from "./frame.mjs";
import { categoryScale, formatTick, linearScale, logScale } from "./scale.mjs";

const WIDTH = 720;
const GAP = 22;
const CELL_HEIGHT = 290;
const FONT = 14;
const LAYERS = new Set(["line", "step", "area", "scatter", "bar", "errorbar", "band", "stem", "rule", "text"]);
const MARKERS = new Set(["none", "circle", "triangle", "triangle-down", "square", "diamond", "plus", "cross", "star"]);
const DASHES = new Set(["solid", "dashed", "dotted", "dashdot", "longdash", "dashdotdot"]);
const DASH_CLASS = new Map([...DASHES].map((value, index) => [value, "dash-" + (index + 1)]));

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(label + "는 객체여야 한다");
  return value;
}

function finite(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number : null;
}
function ratio(value, offset, size) {
  const number = finite(value);
  return number === null || number < 0 || number > 1 ? NaN : offset + number * size;
}

function requiredField(row, field, label) {
  if (!field || !(field in row)) throw new Error(label + ": 없는 열 " + field);
}

function loadData(name, definition, resolve) {
  object(definition, "자료 " + name);
  let rows = definition.rows;
  if (definition.src) {
    if (typeof definition.src !== "string" ||
        !/^data\/[a-zA-Z0-9_/-]+\.(?:csv|tsv)$/.test(definition.src) ||
        definition.src.split("/").includes(".."))
      throw new Error("자료 파일은 data/ 아래의 CSV·TSV만 읽는다");
    const source = resolve?.(definition.src);
    const delimiter = delimiterFor(definition.src);
    if (typeof source !== "string" || !delimiter)
      throw new Error("자료 " + name + "을 읽지 못했다: " + definition.src);
    const parsed = parseDelimited(source, delimiter);
    if (parsed.length < 2) throw new Error("자료 " + name + "에 머리 행과 값이 필요하다");
    const [header, ...data] = parsed;
    if (new Set(header).size !== header.length || header.some((field) => !field))
      throw new Error("자료 " + name + "의 열 이름이 비었거나 중복됐다");
    rows = data.map((line) => Object.fromEntries(header.map((field, index) => [field, line[index] ?? ""])));
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000 ||
      rows.some((row) => !row || typeof row !== "object" || Array.isArray(row)))
    throw new Error("자료 " + name + "은 1~10000개의 행이 필요하다");
  return rows.map((row) => ({ ...row }));
}

function transform(rows, step) {
  object(step, "변환");
  const as = step.as;
  if (!as || typeof as !== "string" || !rows.length) throw new Error("변환의 as가 필요하다");
  if (as in rows[0]) throw new Error("변환 열 이름이 이미 있다: " + as);
  const column = step.column;
  if (step.op !== "ratio") requiredField(rows[0], column, "변환");
  if (step.op === "moving-average") {
    const window = Number(step.window);
    if (!Number.isInteger(window) || window < 1 || window > 365)
      throw new Error("이동 평균의 window는 1~365여야 한다");
    rows.forEach((row, index) => {
      const values = rows.slice(Math.max(0, index - window + 1), index + 1)
        .map((item) => finite(item[column]));
      row[as] = values.length === window && values.every((value) => value !== null)
        ? values.reduce((sum, value) => sum + value, 0) / window : null;
    });
  } else if (step.op === "cumulative") {
    let total = 0;
    rows.forEach((row) => {
      const value = finite(row[column]);
      row[as] = value === null ? null : (total += value);
    });
  } else if (step.op === "ratio") {
    requiredField(rows[0], step.numerator, "변환");
    requiredField(rows[0], step.denominator, "변환");
    rows.forEach((row) => {
      const top = finite(row[step.numerator]);
      const bottom = finite(row[step.denominator]);
      row[as] = top === null || bottom === null || bottom === 0 ? null : top / bottom;
    });
  } else throw new Error("지원하지 않는 자료 변환: " + step.op);
}

function layoutOf(document) {
  const panels = object(document.panels, "panels");
  if (Object.keys(panels).some((id) => !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id)))
    throw new Error("패널 이름에는 영문·숫자·밑줄·하이픈만 쓴다");
  const grid = document.layout?.grid || document.layout?.rows?.map((id) => [id]);
  if (!Array.isArray(grid) || !grid.length || grid.length > 4 ||
      grid.some((row) => !Array.isArray(row) || row.length !== grid[0].length ||
        row.length < 1 || row.length > 3))
    throw new Error("layout은 1~4행, 1~3열의 직사각형이어야 한다");
  const positions = new Map();
  grid.forEach((row, y) => row.forEach((id, x) => {
    if (id === null || id === ".") return;
    if (!Object.hasOwn(panels, id)) throw new Error("없는 패널: " + id);
    const old = positions.get(id) || { left: x, top: y, right: x, bottom: y };
    old.left = Math.min(old.left, x);
    old.right = Math.max(old.right, x);
    old.top = Math.min(old.top, y);
    old.bottom = Math.max(old.bottom, y);
    positions.set(id, old);
  }));
  if (!positions.size) throw new Error("그릴 패널이 없다");
  if (Object.keys(panels).some((id) => !positions.has(id)))
    throw new Error("배치되지 않은 패널이 있다");
  for (const [id, box] of positions)
    for (let y = box.top; y <= box.bottom; y++)
      for (let x = box.left; x <= box.right; x++)
        if (grid[y][x] !== id) throw new Error("패널 " + id + "의 영역은 직사각형이어야 한다");
  return { grid, positions };
}

function layerRows(layer, datasets) {
  if (!Object.hasOwn(datasets, layer.dataset))
    throw new Error("없는 자료: " + layer.dataset);
  const data = datasets[layer.dataset];
  if (layer.type !== "rule" && layer.type !== "text") {
    requiredField(data[0], layer.x, layer.type);
    requiredField(data[0], layer.y, layer.type);
  }
  if (layer.type === "errorbar" || layer.type === "band") {
    requiredField(data[0], layer.low, "오차막대");
    requiredField(data[0], layer.high, "오차막대");
  }
  return data;
}

function scaleOf(values, size, settings = {}, zero = false, categories = null) {
  if (categories) {
    if (settings?.scale === "log") throw new Error("문자 범주축은 로그축으로 그릴 수 없다");
    return categoryScale({ labels: categories, size });
  }
  const numeric = values.map(finite).filter((value) => value !== null);
  if (!numeric.length) throw new Error("축에 쓸 숫자가 없다");
  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const limits = Array.isArray(settings.limits) && settings.limits.length === 2 &&
    settings.limits.every((value) => finite(value) !== null) &&
    Number(settings.limits[0]) < Number(settings.limits[1])
    ? settings.limits.map(Number) : null;
  if (settings.scale === "log") {
    if (limits && limits.some((value) => value <= 0))
      throw new Error("로그축 범위는 양수여야 한다");
    if (numeric.every((value) => value <= 0)) throw new Error("로그축에는 양수가 필요하다");
    return logScale({
      min: min === max ? min / 10 : min,
      max: min === max ? max * 10 : max,
      size, limits,
    });
  }
  return linearScale({
    min, max, size, zero, limits,
    integral: numeric.every(Number.isInteger),
    ticks: Math.max(2, Math.round(size / 70)),
    fit: !zero,
  });
}

function pathOf(points, step = false) {
  let path = "";
  let last = null;
  for (const point of points) {
    if (!point) { last = null; continue; }
    if (!last) path += " M" + n(point.x) + " " + n(point.y);
    else if (step) path += " H" + n(point.x) + " V" + n(point.y);
    else path += " L" + n(point.x) + " " + n(point.y);
    last = point;
  }
  return path.trim();
}

function drawLayer(layer, rows, mapX, mapY, baseline, band, index, prefix,
  barIndex = 0, barCount = 1) {
  if (layer.type === "rule") {
    const x = layer.coordinate === "panel"
      ? ratio(layer.x, baseline.left, baseline.width) : mapX(layer.x);
    if (!Number.isFinite(x)) return "";
    return '<g class="chart-annotation"><line class="chart-guide" x1="' + n(x) +
      '" x2="' + n(x) + '" y1="' + n(baseline.top) + '" y2="' + n(baseline.bottom) +
      '"/><text class="chart-point-label" x="' + n(x + 4) + '" y="' +
      n(baseline.top + 15) + '">' + esc(layer.label || "") + "</text></g>";
  }
  if (layer.type === "text") {
    const x = layer.coordinate === "panel"
      ? ratio(layer.x, baseline.left, baseline.width) : mapX(layer.x);
    const fraction = finite(layer.y);
    const y = layer.coordinate === "panel"
      ? fraction === null ? NaN : ratio(1 - fraction, baseline.top, baseline.height)
      : mapY(layer.y);
    return Number.isFinite(x) && Number.isFinite(y)
      ? '<text class="chart-point-label" x="' + n(x) + '" y="' + n(y) + '">' +
        esc(layer.label || "") + "</text>" : "";
  }
  const points = rows.map((row) => {
    const x = mapX(row[layer.x]);
    const y = mapY(row[layer.y], layer.axis);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y, row } : null;
  });
  const dash = DASH_CLASS.get(layer.dash) || "dash-" + (index % 6 + 1);
  const marker = MARKERS.has(layer.marker) ? layer.marker : layer.type === "scatter" ? "circle" : "none";
  const size = Math.min(16, Math.max(2, finite(layer.size) || 7));
  const width = Math.min(5, Math.max(0.5, finite(layer.width) || 1.6));
  const shade = Number.isInteger(Number(layer.shade)) && Number(layer.shade) >= 1 &&
    Number(layer.shade) <= 6 ? Number(layer.shade) - 1 : index;
  const line = layer.type === "line" || layer.type === "step" || layer.type === "area";
  const shapes = [];
  if (layer.type === "area") {
    const segments = [];
    let part = [];
    const flush = () => {
      if (!part.length) return;
      const first = part[0], last = part.at(-1);
      const d = pathOf(part) + " L" + n(last.x) + " " + n(baseline.zero) +
        " L" + n(first.x) + " " + n(baseline.zero) + " Z";
      segments.push('<path' + paint("chart-area", shade, layer.fill || "shade", prefix) +
        ' d="' + d + '"/>');
      part = [];
    };
    for (const point of points) { if (point) part.push(point); else flush(); }
    flush();
    shapes.push(...segments);
  }
  if (layer.type === "band") {
    let segment = [];
    const flush = () => {
      if (segment.length) {
        const upper = segment.map((point) => ({ x: point.x, y: mapY(point.row[layer.high], layer.axis) }));
        const lower = segment.map((point) => ({ x: point.x, y: mapY(point.row[layer.low], layer.axis) }));
        const outline = pathOf(upper) + " " + pathOf(lower.reverse()).replace(/^M/, "L") + " Z";
        shapes.push('<path' + paint("chart-area", shade, layer.fill || "shade", prefix) +
          ' d="' + outline + '"/>');
        segment = [];
      }
    };
    for (const point of points) {
      if (point && Number.isFinite(mapY(point.row[layer.low], layer.axis)) &&
          Number.isFinite(mapY(point.row[layer.high], layer.axis))) segment.push(point);
      else flush();
    }
    flush();
  }
  if (line) shapes.push('<path class="chart-line ' + dash + '" stroke-width="' +
    width + '" style="stroke-width:' + width + 'px" d="' +
    pathOf(points, layer.type === "step") + '"/>');
  if (layer.type === "bar") {
    const barWidth = Math.max(2, Math.min(band * 0.75 / barCount, 40));
    points.forEach((point) => {
      if (!point) return;
      const top = Math.min(point.y, baseline.zero);
      const height = Math.abs(baseline.zero - point.y);
      const offset = (barIndex - (barCount - 1) / 2) * barWidth;
      shapes.push('<rect' + paint("chart-bar", shade, layer.fill || "shade", prefix) +
        ' x="' + n(point.x + offset - barWidth / 2) + '" y="' + n(top) +
        '" width="' + n(barWidth) + '" height="' + n(height) + '"/>');
    });
  }
  if (layer.type === "errorbar") points.forEach((point) => {
    if (!point) return;
    const low = finite(point.row[layer.low]);
    const high = finite(point.row[layer.high]);
    if (low === null || high === null) return;
    const y1 = mapY(low, layer.axis);
    const y2 = mapY(high, layer.axis);
    if (!Number.isFinite(y1) || !Number.isFinite(y2)) return;
    shapes.push('<path class="chart-error" d="M' + n(point.x) + " " + n(y1) +
      " V" + n(y2) + " M" + n(point.x - 4) + " " + n(y1) + " h8 M" +
      n(point.x - 4) + " " + n(y2) + ' h8"/>');
  });
  if (layer.type === "stem") points.forEach((point) => {
    if (!point) return;
    shapes.push('<line class="chart-line" x1="' + n(point.x) + '" x2="' +
      n(point.x) + '" y1="' + n(baseline.zero) + '" y2="' + n(point.y) + '"/>');
  });
  if (marker !== "none" || layer.type === "scatter")
    shapes.push('<g class="chart-marker">' + points.filter(Boolean)
      .map((point) => markerSvg(marker, point.x, point.y, size)).join("") + "</g>");
  return '<g class="chart-series">' + shapes.join("") + "</g>";
}

function panelSvg(id, panel, datasets, width, height, offsetX, offsetY, shared, prefix) {
  object(panel, "패널 " + id);
  if (!Array.isArray(panel.layers) || !panel.layers.length || panel.layers.length > 32)
    throw new Error("패널 " + id + "에는 1~32개의 층이 필요하다");
  const layers = panel.layers.map((layer) => {
    object(layer, "층");
    if (!LAYERS.has(layer.type)) throw new Error("지원하지 않는 층: " + layer.type);
    return { ...layer, rows: layer.type === "rule" || layer.type === "text"
      ? [] : layerRows(layer, datasets) };
  });
  const xValues = layers.flatMap((layer) => layer.rows.map((row) => row[layer.x]))
    .concat(layers.filter((layer) => (layer.type === "rule" || layer.type === "text") &&
      layer.coordinate !== "panel")
      .map((layer) => layer.x));
  const shareValues = shared ? shared.values : xValues;
  const allNumeric = shareValues.every((value) => value === "" || value == null || finite(value) !== null);
  const categories = allNumeric ? null : [...new Set(shareValues.map(String).filter(Boolean))];
  const yValues = layers.filter((layer) => layer.type !== "rule" && layer.type !== "text")
    .flatMap((layer) => layer.rows.flatMap((row) => layer.type === "errorbar" || layer.type === "band"
      ? [row[layer.low], row[layer.high], row[layer.y]] : [row[layer.y]]));
  const leftValues = layers.filter((layer) => layer.axis !== "right" &&
      layer.type !== "rule" && layer.type !== "text")
    .flatMap((layer) => layer.rows.flatMap((row) => layer.type === "errorbar" || layer.type === "band"
      ? [row[layer.low], row[layer.high], row[layer.y]] : [row[layer.y]]));
  const rightValues = layers.filter((layer) => layer.axis === "right")
    .flatMap((layer) => layer.rows.flatMap((row) => layer.type === "errorbar" || layer.type === "band"
      ? [row[layer.low], row[layer.high], row[layer.y]] : [row[layer.y]]));
  const left = 62, right = rightValues.length ? 61 : 20;
  const plot = { left, top: 35, width: width - left - right, height: height - 89 };
  if (plot.width < 60 || plot.height < 80) throw new Error("패널이 너무 작다");
  const xScale = scaleOf(shareValues, plot.width, panel.x, false, categories);
  const yScale = scaleOf(leftValues.length ? leftValues : yValues, plot.height, panel.y,
    layers.some((layer) => layer.type === "bar"));
  const y2Scale = rightValues.length ? scaleOf(rightValues, plot.height, panel.y2) : null;
  const xLabels = categories || xScale.ticks.map(formatTick);
  const plotX = (value) => {
    if (value === "" || value == null) return NaN;
    const index = categories?.indexOf(String(value));
    const number = finite(value);
    if (categories && index < 0 || !categories &&
        (number === null || panel.x?.scale === "log" && number <= 0)) return NaN;
    return plot.left + xScale.map(categories ? index : number);
  };
  const plotY = (value, axis = "left") => {
    const number = finite(value);
    if (number === null || (axis === "right" ? panel.y2 : panel.y)?.scale === "log" &&
        number <= 0) return NaN;
    return plot.top + plot.height - (axis === "right" && y2Scale ? y2Scale : yScale).map(number);
  };
  const zero = plotY(0);
  const baseline = {
    left: plot.left, top: plot.top, bottom: plot.top + plot.height,
    width: plot.width, height: plot.height,
    zero: Number.isFinite(zero) ? zero : plot.top + plot.height,
  };
  const clipId = prefix + "-" + id.replace(/[^a-zA-Z0-9_-]/g, "_") + "-clip";
  const barLayers = layers.filter((layer) => layer.type === "bar");
  const marks = layers.map((layer, index) => {
    const axisZero = plotY(0, layer.axis);
    return drawLayer(layer, layer.rows, plotX, plotY,
      { ...baseline, zero: Number.isFinite(axisZero) ? axisZero : baseline.bottom },
      categories ? xScale.band : plot.width / Math.max(1, xValues.length),
      index, prefix, barLayers.indexOf(layer), barLayers.length);
  }).join("");
  const showX = !shared || shared.bottomIds.has(id);
  const axis = axisX({ scale: xScale, labels: xLabels, plot, fontSize: FONT,
    show: showX ? null : xScale.ticks.map(() => false) }) +
    axisY({ scale: yScale, plot, fontSize: FONT }) +
    (y2Scale ? axisY({ scale: y2Scale, plot, fontSize: FONT, side: "right" }) : "") +
    (showX && panel.x?.label ? '<text class="chart-axis-name" x="' +
      n(plot.left + plot.width / 2) + '" y="' + n(height - 4) +
      '" text-anchor="middle">' + esc(panel.x.label) + "</text>" : "") +
    (panel.y?.label ? '<text class="chart-axis-name" transform="translate(14 ' +
      n(plot.top + plot.height / 2) + ') rotate(-90)" text-anchor="middle">' +
      esc(panel.y.label) + "</text>" : "") +
    (y2Scale && panel.y2?.label ? '<text class="chart-axis-name" transform="translate(' +
      n(width - 12) + " " + n(plot.top + plot.height / 2) +
      ') rotate(90)" text-anchor="middle">' + esc(panel.y2.label) + "</text>" : "");
  const title = panel.title
    ? '<text class="chart-panel-title" x="' + n(plot.left) + '" y="20">' +
      esc(panel.title) + "</text>" : "";
  const grid = gridLines({ scale: yScale, plot, axis: "y", show: panel.grid !== false }) +
    gridLines({ scale: xScale, plot, axis: "x", show: panel.grid !== false && !categories });
  const legend = layers.map((layer, index) => ({ layer, index }))
    .filter(({ layer }) => layer.label && layer.type !== "rule" &&
      layer.type !== "text").map(({ layer, index }, legendIndex) => {
    const icon = layer.type === "bar" || layer.type === "area" || layer.type === "band"
      ? swatchBox(Number(layer.shade) >= 1 && Number(layer.shade) <= 6
        ? Number(layer.shade) - 1 : index, layer.fill || "shade", prefix)
      : swatchLine(index, layer.marker === "none" ? "" :
        layer.marker || (layer.type === "scatter" ? "circle" : ""),
        DASH_CLASS.get(layer.dash) || "");
    return '<g transform="translate(' + n(plot.left + legendIndex * 115) + " " +
      n(height - 20) + ')">' + icon +
      '<text class="chart-legend-label" x="32" y="4">' +
      esc(layer.label) + "</text></g>";
  }).join("");
  return '<g transform="translate(' + n(offsetX) + " " + n(offsetY) + ')">' +
    '<defs><clipPath id="' + clipId + '"><rect x="' + n(plot.left) + '" y="' +
    n(plot.top) + '" width="' + n(plot.width) + '" height="' + n(plot.height) +
    '"/></clipPath></defs>' + title + '<g class="chart-grid">' + grid +
    '</g><g class="chart-plot" clip-path="url(#' + clipId + ')">' + marks +
    '</g><g class="chart-axis">' + axis + "</g>" + legend + "</g>";
}

function dataTables(datasets) {
  return Object.entries(datasets).map(([name, rows]) => {
    const fields = Object.keys(rows[0]);
    return '<details class="chart-data-sheet"><summary>자료: ' + esc(name) +
      '</summary><div class="table-wrap"><table class="chart-data"><thead><tr>' +
      fields.map((field) => "<th>" + esc(field) + "</th>").join("") +
      "</tr></thead><tbody>" + rows.map((row) => "<tr>" +
        fields.map((field) => "<td>" + esc(row[field] ?? "") + "</td>").join("") +
        "</tr>").join("") + "</tbody></table></div></details>";
  }).join("");
}

/** A versioned chart document, rendered by the same code in dev and build. */
export function renderChartDocument(document, inline, index = 0, options = {}) {
  object(document, "그림 문서");
  if (document.version !== 1) throw new Error("지원하지 않는 그림 문서 버전");
  const definitions = object(document.datasets, "datasets");
  if (!Object.keys(definitions).length || Object.keys(definitions).length > 8)
    throw new Error("자료는 1~8개여야 한다");
  if (Object.keys(definitions).some((name) => !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name)))
    throw new Error("자료 이름에는 영문·숫자·밑줄·하이픈만 쓴다");
  const datasets = Object.fromEntries(Object.entries(definitions)
    .map(([name, definition]) => [name, loadData(name, definition, options.resolve)]));
  for (const step of document.transforms || []) {
    const rows = datasets[step.dataset];
    if (!rows) throw new Error("변환할 자료가 없다: " + step.dataset);
    transform(rows, step);
  }
  const { grid, positions } = layoutOf(document);
  if ((document.layout.shareX || []).some((id) => !positions.has(id)))
    throw new Error("공유할 가로축의 패널이 없다");
  const cellWidth = (WIDTH - GAP * (grid[0].length - 1)) / grid[0].length;
  const totalHeight = grid.length * CELL_HEIGHT + (grid.length - 1) * GAP;
  const prefix = "chart" + index;
  const sharedIds = new Set(document.layout?.shareX || []);
  const sharedValues = [...sharedIds].flatMap((id) =>
    (document.panels[id]?.layers || []).flatMap((layer) =>
      Object.hasOwn(datasets, layer.dataset)
        ? datasets[layer.dataset].map((row) => row[layer.x])
        : layer.coordinate === "panel" ? [] : [layer.x]));
  const shared = sharedIds.size ? {
    values: sharedValues,
    bottomIds: new Set([...positions].filter(([id, box]) =>
      sharedIds.has(id) && ![...positions].some(([otherId, other]) =>
        otherId !== id && sharedIds.has(otherId) && other.bottom > box.bottom &&
        other.left <= box.right && other.right >= box.left)).map(([id]) => id)),
  } : null;
  const panels = [...positions].map(([id, box]) => panelSvg(id,
    document.panels[id], datasets,
    cellWidth * (box.right - box.left + 1) + GAP * (box.right - box.left),
    CELL_HEIGHT * (box.bottom - box.top + 1) + GAP * (box.bottom - box.top),
    box.left * (cellWidth + GAP), box.top * (CELL_HEIGHT + GAP),
    sharedIds.has(id) ? shared : null, prefix)).join("");
  const numbered = numberCaption(options.numbering, "fig", document.caption || "");
  const { main, aside } = splitCaption(numbered.text);
  const title = String(document.title || main || "복합 그래프").replace(/<[^>]*>/g, "");
  const caption = numbered.prefix || numbered.text
    ? '<figcaption class="chart-caption"><div class="caption-row"><span class="caption-text">' +
      (numbered.prefix ? '<span class="caption-number">' + esc(numbered.prefix) +
      "</span> " : "") + inline(main) + "</span>" +
      (aside ? '<span class="caption-aside">' + inline(aside) + "</span>" : "") +
      "</div></figcaption>" : "";
  return '<figure class="chart"' + (numbered.id ? ' id="' + esc(numbered.id) + '"' : "") +
    ">" + caption + '<div class="chart-wrap"><svg class="chart-svg" viewBox="0 0 ' +
    WIDTH + " " + totalHeight + '" role="img" aria-labelledby="' + prefix +
    '-title"><title id="' + prefix + '-title">' + esc(title) + '</title><defs>' +
    hatchDefs(prefix) + "</defs>" + panels + "</svg></div>" + dataTables(datasets) +
    (document.note ? '<p class="chart-note">' + inline(document.note) + "</p>" : "") +
    "</figure>";
}
