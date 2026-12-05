// Column separator dashes express which content should remain unwrapped first.
// Unlike percentage widths, this uses the actual rendered text and available
// space, so a short preferred column does not waste half of the table.
const documents = new WeakMap();

export function allocateColumnWidths(priorities, desired, available) {
  const count = priorities.length;
  if (!count || available <= 0) return [];
  const floor = Math.min(48, available / count);
  const widths = Array(count).fill(floor);
  let room = Math.max(0, available - floor * count);
  const levels = [...new Set(priorities)].sort((a, b) => b - a);
  for (const level of levels) {
    const indices = priorities.flatMap((value, index) => value === level ? [index] : []);
    const needs = indices.map((index) => Math.max(0, desired[index] - widths[index]));
    const total = needs.reduce((sum, need) => sum + need, 0);
    if (!total) continue;
    const share = Math.min(1, room / total);
    indices.forEach((index, at) => { widths[index] += needs[at] * share; });
    room -= total * share;
    if (room <= 0) break;
  }
  // Extra space after every column fits is shared; priority is a promise to
  // fit content first, not a permanent claim on a fraction of the width.
  if (room > 0) widths.forEach((_, index) => { widths[index] += room / count; });
  return widths;
}

function naturalWidth(cell, wrap) {
  const doc = cell.ownerDocument;
  const style = doc.defaultView.getComputedStyle(cell);
  const probe = doc.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;pointer-events:none;" +
    "display:block;width:max-content;max-width:none;white-space:nowrap;";
  probe.style.font = style.font;
  probe.style.letterSpacing = style.letterSpacing;
  probe.style.padding = style.padding;
  for (const child of cell.childNodes) probe.append(child.cloneNode(true));
  wrap.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

function fit(table) {
  const wrap = table.closest(".table-wrap");
  if (!wrap) return;
  const priorities = table.dataset.columnPriority.split(",").map(Number);
  const available = wrap.clientWidth;
  if (!available || priorities.some((value) => !Number.isFinite(value))) return;
  const desired = Array(priorities.length).fill(0);
  for (const row of table.rows) {
    for (const cell of row.cells) {
      if (cell.colSpan !== 1) continue;
      const index = Number(cell.dataset.tableColumn);
      if (Number.isInteger(index) && index < desired.length)
        desired[index] = Math.max(desired[index], naturalWidth(cell, wrap));
    }
  }
  const widths = allocateColumnWidths(priorities, desired, available);
  let group = table.querySelector(":scope > colgroup");
  if (!group) {
    group = table.ownerDocument.createElement("colgroup");
    for (const _ of priorities) group.append(table.ownerDocument.createElement("col"));
    table.insertBefore(group, table.tBodies[0]);
  }
  [...group.children].forEach((col, index) => { col.style.width = `${widths[index]}px`; });
  table.classList.add("is-sized");
}

export function layoutPriorityTables(doc = document) {
  let state = documents.get(doc);
  if (!state) {
    const ViewResizeObserver = doc.defaultView?.ResizeObserver;
    state = { observer: null, widths: new WeakMap(), tables: [] };
    if (ViewResizeObserver) {
      state.observer = new ViewResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.target.clientWidth;
          if (state.widths.get(entry.target) === width) continue;
          state.widths.set(entry.target, width);
          for (const table of state.tables)
            if (table.closest(".table-wrap") === entry.target) fit(table);
        }
      });
    } else {
      doc.defaultView?.addEventListener("resize", () => layoutPriorityTables(doc));
    }
    doc.fonts?.ready.then(() => layoutPriorityTables(doc));
    documents.set(doc, state);
  }
  state.observer?.disconnect();
  state.tables = [...doc.querySelectorAll("table[data-column-priority]")];
  state.widths = new WeakMap();
  for (const table of state.tables) {
    fit(table);
    const wrap = table.closest(".table-wrap");
    if (wrap) {
      state.widths.set(wrap, wrap.clientWidth);
      state.observer?.observe(wrap);
    }
  }
}
