// Lossless-enough editor model for the chart's pipe grid. Unknown lines are
// rejected rather than rewritten or silently discarded by a visual edit.
const RULE = /^:?-+:?$/;
const CELL_KEYS = new Set(["dash", "marker", "shade", "fill", "fill-to",
  "axis", "role", "width", "label", "guide"]);

function pieces(line) {
  const result = [];
  let part = "";
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && (line[i + 1] === "|" || line[i + 1] === "\\")) {
      part += line[i + 1];
      i++;
    } else if (line[i] === "|") {
      result.push(part.trim());
      part = "";
    } else part += line[i];
  }
  result.push(part.trim());
  return result;
}

function cellOf(source) {
  let value = source.trim();
  let attrs = "";
  const lead = value.match(/^\{([^}]*)\}\s*/);
  if (lead) {
    attrs = lead[1];
    value = value.slice(lead[0].length);
  }
  const tail = value.match(/\s*\{([^}]*)\}$/);
  if (tail && tail[1].split(/[,\s]+/).filter(Boolean)
    .every((part) => CELL_KEYS.has(part.split("=")[0].toLowerCase()))) {
    attrs = [attrs, tail[1]].filter(Boolean).join(", ");
    value = value.slice(0, tail.index);
  }
  return { value: value.trim(), attrs };
}

function rowOf(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) throw new Error("격자 밖의 줄은 표 화면에서 고칠 수 없다");
  const tail = trimmed.match(/\|\s*\{([^}]*)\}\s*$/);
  const body = tail ? trimmed.slice(0, tail.index + 1) : trimmed;
  const cells = pieces(body).slice(1);
  if (body.endsWith("|")) cells.pop();
  if (!cells.length) throw new Error("빈 행은 표 화면에서 고칠 수 없다");
  if (cells.every((part) => RULE.test(part.replace(/\{[^}]*\}/g, "").trim())))
    return { kind: "rule", raw: line };
  return { kind: "row", cells: cells.map(cellOf), attrs: tail?.[1] || "" };
}

/** Parse a pipe grid without dropping comments, captions or other syntax. */
export function parseEditableGrid(source) {
  const lines = String(source).split(/\r?\n/);
  const rows = lines.map((line, index) => {
    if (!line.trim()) return { kind: "blank", raw: line };
    try { return rowOf(line); }
    catch (error) { throw new Error("줄 " + (index + 1) + ": " + error.message); }
  });
  return { rows };
}

function attrText(text) {
  const value = String(text || "").trim();
  if (/[{}\r\n]/.test(value)) throw new Error("속성에는 중괄호·줄바꿈을 넣을 수 없다");
  return value ? " {" + value + "}" : "";
}

function valueText(text) {
  return String(text ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}

export function serializeEditableGrid(model) {
  return model.rows.map((row) => {
    if (row.kind !== "row") return row.raw;
    return "| " + row.cells.map((cell) => valueText(cell.value) + attrText(cell.attrs))
      .join(" | ") + " |" + attrText(row.attrs);
  }).join("\n");
}

export function addEditableRow(model, after = -1) {
  const width = Math.max(2, ...model.rows.filter((row) => row.kind === "row")
    .map((row) => row.cells.length));
  const at = after < 0 ? model.rows.length : after + 1;
  model.rows.splice(at, 0, {
    kind: "row", cells: Array.from({ length: width }, () => ({ value: "", attrs: "" })),
    attrs: "",
  });
  return model;
}

export function addEditableColumn(model) {
  for (const row of model.rows)
    if (row.kind === "row") row.cells.push({ value: "", attrs: "" });
  return model;
}
