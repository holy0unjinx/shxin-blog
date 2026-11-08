// dev 전용 그래프 편집기. 나가는 빌드에는 이 파일이 들어가지 않는다.
//
// 글 편집기와 같은 결정을 따른다 — 그래프를 여기서 그리지 않는다. 펜스를
// 서버로 보내고 서버가 빌드와 같은 함수로 그려 돌려준다. 그래서 미리보기와
// 나갈 그림이 어긋날 방법이 없고, 이 파일은 글을 만드는 일만 한다.
//
// 격자가 원본이다. 왼쪽 손잡이는 펜스 첫 줄의 `{…}`만 고쳐 쓴다 — 격자를
// 손으로 고치는 길을 막지 않으려는 것이고, 그래서 손잡이와 글이 서로를
// 덮어쓰는 일이 없다.

import { readAttrs } from "./attrs.mjs";
import {
  addEditableColumn,
  addEditableRow,
  parseEditableGrid,
  serializeEditableGrid,
} from "./chart-grid.mjs";

(() => {
  const root = document.querySelector(".chart-edit");
  if (!root) return;

  const config = JSON.parse(root.querySelector(".chart-data").textContent);
  const typeSelect = root.querySelector("[data-chart-type]");
  const readingHelp = root.querySelector("[data-reading-help]");
  const ownBox = root.querySelector("[data-own-fields]");
  const grid = root.querySelector(".chart-grid");
  const fence = root.querySelector(".chart-fence");
  const above = root.querySelector("[data-cap-above]");
  const below = root.querySelector("[data-cap-below]");
  const frame = root.querySelector(".chart-frame");
  const status = root.querySelector(".chart-status");
  const copy = root.querySelector(".chart-copy");
  const reset = root.querySelector(".chart-reset");
  const sourceTab = root.querySelector("[data-grid-source]");
  const tableTab = root.querySelector("[data-grid-table]");
  const tableBox = root.querySelector(".chart-table-editor");
  const sheet = root.querySelector("[data-grid-sheet]");
  const cellAttrs = root.querySelector("[data-cell-attrs]");
  const rowButton = root.querySelector("[data-grid-row]");
  const columnButton = root.querySelector("[data-grid-column]");
  const undoButton = root.querySelector("[data-grid-undo]");
  const redoButton = root.querySelector("[data-grid-redo]");
  let tableModel = null;
  let chosenCell = null;
  const undo = [];
  const redo = [];

  const STORE = "paper-blog-chart";

  function say(message) {
    status.textContent = message;
  }

  function saveUndo() {
    undo.push(JSON.stringify(tableModel));
    if (undo.length > 50) undo.shift();
    redo.length = 0;
  }

  function syncTable() {
    try {
      grid.value = serializeEditableGrid(tableModel);
      schedule();
    } catch (error) {
      say(error.message);
    }
  }

  function renderTable() {
    sheet.replaceChildren();
    if (!tableModel) return;
    const table = document.createElement("table");
    table.className = "chart-cell-table";
    const tbody = document.createElement("tbody");
    tableModel.rows.forEach((row, rowIndex) => {
      if (row.kind !== "row") return;
      const tr = document.createElement("tr");
      const head = document.createElement("th");
      const up = document.createElement("button");
      up.type = "button";
      up.textContent = "↑";
      up.title = "행 올리기";
      up.addEventListener("click", () => {
        if (rowIndex <= 0 || tableModel.rows[rowIndex - 1].kind !== "row") return;
        saveUndo();
        [tableModel.rows[rowIndex - 1], tableModel.rows[rowIndex]] =
          [tableModel.rows[rowIndex], tableModel.rows[rowIndex - 1]];
        renderTable();
        syncTable();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.title = "행 삭제";
      remove.addEventListener("click", () => {
        saveUndo();
        tableModel.rows.splice(rowIndex, 1);
        chosenCell = null;
        renderTable();
        syncTable();
      });
      head.append(up, remove);
      tr.append(head);
      row.cells.forEach((cell, cellIndex) => {
        const td = document.createElement("td");
        const input = document.createElement("input");
        input.type = "text";
        input.value = cell.value;
        input.setAttribute("aria-label", (rowIndex + 1) + "행 " + (cellIndex + 1) + "열");
        input.addEventListener("focus", () => {
          chosenCell = cell;
          cellAttrs.value = cell.attrs;
        });
        input.addEventListener("input", () => {
          saveUndo();
          cell.value = input.value;
          syncTable();
        });
        input.addEventListener("paste", (event) => {
          const text = event.clipboardData?.getData("text/plain") || "";
          if (!text.includes("\t") && !text.includes("\n")) return;
          event.preventDefault();
          saveUndo();
          const pasted = text.trimEnd().split(/\r?\n/).map((line) => line.split("\t"));
          while (tableModel.rows.length <= rowIndex + pasted.length - 1)
            addEditableRow(tableModel);
          const needed = cellIndex + Math.max(...pasted.map((line) => line.length));
          while (tableModel.rows.some((item) => item.kind === "row" && item.cells.length < needed))
            addEditableColumn(tableModel);
          pasted.forEach((line, y) => line.forEach((value, x) => {
            const target = tableModel.rows[rowIndex + y];
            if (target.kind === "row") target.cells[cellIndex + x].value = value;
          }));
          renderTable();
          syncTable();
        });
        td.append(input);
        tr.append(td);
      });
      const props = document.createElement("td");
      const attrInput = document.createElement("input");
      attrInput.type = "text";
      attrInput.value = row.attrs;
      attrInput.placeholder = "행 속성";
      attrInput.setAttribute("aria-label", (rowIndex + 1) + "행 속성");
      attrInput.addEventListener("input", () => {
        saveUndo();
        row.attrs = attrInput.value;
        syncTable();
      });
      props.append(attrInput);
      tr.append(props);
      tbody.append(tr);
    });
    table.append(tbody);
    sheet.append(table);
  }

  sourceTab.addEventListener("click", () => {
    tableBox.hidden = true;
    grid.hidden = false;
    for (const button of [rowButton, columnButton, undoButton, redoButton]) button.hidden = true;
  });
  tableTab.addEventListener("click", () => {
    try {
      tableModel = parseEditableGrid(grid.value);
      renderTable();
      grid.hidden = true;
      tableBox.hidden = false;
      for (const button of [rowButton, columnButton, undoButton, redoButton]) button.hidden = false;
    } catch (error) { say(error.message); }
  });
  cellAttrs.addEventListener("input", () => {
    if (!chosenCell) return;
    saveUndo();
    chosenCell.attrs = cellAttrs.value;
    syncTable();
  });
  rowButton.addEventListener("click", () => {
    saveUndo();
    addEditableRow(tableModel);
    renderTable();
    syncTable();
  });
  columnButton.addEventListener("click", () => {
    saveUndo();
    addEditableColumn(tableModel);
    renderTable();
    syncTable();
  });
  undoButton.addEventListener("click", () => {
    if (!undo.length) return;
    redo.push(JSON.stringify(tableModel));
    tableModel = JSON.parse(undo.pop());
    chosenCell = null;
    renderTable();
    syncTable();
  });
  redoButton.addEventListener("click", () => {
    if (!redo.length) return;
    undo.push(JSON.stringify(tableModel));
    tableModel = JSON.parse(redo.pop());
    chosenCell = null;
    renderTable();
    syncTable();
  });

  // ── 손잡이 → 속성 ────────────────────────────────────────────────────────

  function controls() {
    return [...root.querySelectorAll("[data-attr]")];
  }

  function collect() {
    const attrs = {};
    for (const field of controls()) {
      const key = field.dataset.attr;
      if (field.type === "checkbox") {
        if (!field.checked) continue;
        attrs[key] = field.dataset.kind === "offFlag" ? "no" : true;
        continue;
      }
      const value = field.value.trim();
      if (value) attrs[key] = value;
    }
    return attrs;
  }

  // readAttrs가 쉼표와 공백 둘 다로 가르므로, 값에 공백이 있으면 거기서
  // 잘려 다음 낱말이 이름 없는 속성이 된다. 쓰는 사람이 그것을 알 길이
  // 없으므로 여기서 말해 준다.
  function spaceWarning(attrs) {
    const spaced = Object.entries(attrs)
      .filter(([, value]) => typeof value === "string" && /\s/.test(value))
      .map(([key]) => key);
    return spaced.length
      ? `값에 공백이 있다 — ${spaced.join(", ")}. 문법이 공백에서 끊으므로 밑줄이나 붙여 쓰기로 적는다.`
      : "";
  }

  // ── 타입이 바뀌면 고유 손잡이가 바뀐다 ───────────────────────────────────

  function fieldMarkup(field) {
    const help = field.help || "";
    const label = `<span class="chart-field-name">${field.key}</span>`;
    if (field.kind === "note") return `<p class="chart-field-note">${help}</p>`;
    if (field.kind === "choice")
      return (
        `<label class="chart-field" title="${help}">${label}` +
        `<select data-attr="${field.key}"><option value="">(기본)</option>` +
        field.values.map((value) => `<option value="${value}">${value}</option>`).join("") +
        `</select></label>`
      );
    if (field.kind === "flag" || field.kind === "offFlag")
      return (
        `<label class="chart-field chart-field-flag" title="${help}">` +
        `<input type="checkbox" data-attr="${field.key}" data-kind="${field.kind}">${label}</label>`
      );
    return (
      `<label class="chart-field" title="${help}">${label}` +
      `<input type="text" data-attr="${field.key}"></label>`
    );
  }

  function showType() {
    const name = typeSelect.value;
    const info = config.types.find((entry) => entry.name === name);
    readingHelp.textContent = info ? `${info.reading} — ${config.readings[info.reading]}` : "";
    const own = (info?.own ?? []).map((key) => config.ownFields[key]).filter(Boolean);
    ownBox.innerHTML = own.length
      ? `<details class="chart-group" open><summary>${name} 고유</summary>` +
        `<div class="chart-fields">${own.map(fieldMarkup).join("")}</div></details>`
      : "";
    bind(ownBox);
  }

  // ── 격자 ─────────────────────────────────────────────────────────────────

  function starterFor(name) {
    if (name === "broken_barh") return config.starters.spans;
    if (["hist", "box", "violin", "ecdf"].includes(name)) return config.starters.samples;
    return config.starters.series;
  }

  // ── 펜스 ─────────────────────────────────────────────────────────────────

  function buildFence() {
    const attrs = collect();
    const head = Object.entries(attrs).map(([key, value]) =>
      value === true ? key : `${key}=${value}`,
    );
    const brace = [`type=${typeSelect.value}`, ...head].join(", ");
    const lines = ["```chart {" + brace + "}"];
    if (above.value.trim()) lines.push(`: ${above.value.trim()}`);
    lines.push(grid.value.replace(/\s+$/, ""));
    if (below.value.trim()) lines.push(`: ${below.value.trim()}`);
    lines.push("```");
    return { text: lines.join("\n"), attrs };
  }

  // ── 미리보기 ─────────────────────────────────────────────────────────────

  let previewHtml = "";
  function showPreview() {
    const doc = frame.contentDocument;
    const target = doc?.querySelector(".write-paper");
    if (!target) return;
    target.innerHTML = previewHtml;
    doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }
  frame.addEventListener("load", showPreview);
  if (frame.contentDocument?.readyState === "complete") showPreview();
  new MutationObserver(() => {
    const doc = frame.contentDocument;
    if (doc) doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // 느린 응답이 빠른 응답을 덮지 않도록 보낸 차례를 센다. 글 편집기와 같다.
  let sent = 0;
  let shown = 0;
  let timer = 0;

  async function draw() {
    const { text, attrs } = buildFence();
    fence.value = text;
    remember();
    const warning = spaceWarning(attrs);
    const mine = ++sent;
    let answer;
    try {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: text }),
      });
      answer = await response.json();
    } catch (error) {
      if (mine > shown) say(`서버에 닿지 못했다 — ${error.message}`);
      return;
    }
    if (mine <= shown) return;
    shown = mine;
    if (!answer.ok) {
      say(`렌더 실패 — ${answer.message}`);
      return;
    }
    previewHtml = answer.content;
    showPreview();
    // 그리지 못한 펜스는 사라지지 않고 코드 블록으로 나온다. 미리보기만
    // 보아서는 그것이 그래프인지 코드인지 헷갈리므로 여기서 말해 준다.
    const drawn = /class="chart[ "]/.test(answer.content);
    const notes = [
      drawn ? "그려졌다" : "그리지 못해 코드 블록으로 나갔다 — type과 숫자를 확인한다",
      warning,
    ].filter(Boolean);
    say(notes.join(" · "));
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(draw, 250);
  }

  // ── 기억 ─────────────────────────────────────────────────────────────────

  function remember() {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          type: typeSelect.value,
          grid: grid.value,
          above: above.value,
          below: below.value,
          attrs: collect(),
        }),
      );
    } catch {
      // 저장이 막힌 창에서도 편집기는 돌아야 한다.
    }
  }

  function restore() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORE) || "null");
    } catch {
      saved = null;
    }
    if (!saved) {
      grid.value = starterFor(typeSelect.value);
      return;
    }
    if (saved.type) typeSelect.value = saved.type;
    showType();
    grid.value = saved.grid ?? starterFor(typeSelect.value);
    above.value = saved.above ?? "";
    below.value = saved.below ?? "";
    for (const [key, value] of Object.entries(saved.attrs ?? {})) {
      const field = root.querySelector(`[data-attr="${CSS.escape(key)}"]`);
      if (!field) continue;
      if (field.type === "checkbox") field.checked = true;
      else field.value = value === true ? "" : value;
    }
  }

  // ── 잇기 ─────────────────────────────────────────────────────────────────

  function bind(scope) {
    for (const field of scope.querySelectorAll("[data-attr]")) {
      if (field.dataset.bound) continue;
      field.dataset.bound = "1";
      field.addEventListener("input", schedule);
      field.addEventListener("change", schedule);
    }
  }

  typeSelect.addEventListener("change", () => {
    if (!tableBox.hidden) sourceTab.click();
    const starter = starterFor(typeSelect.value);
    // 격자를 손대지 않았으면 타입에 맞는 것으로 갈아 준다. 손댄 격자는
    // 그대로 둔다 — 쓰던 자료를 말없이 버리지 않는다.
    const untouched = Object.values(config.starters).includes(grid.value.trim());
    if (untouched) grid.value = starter;
    showType();
    schedule();
  });

  for (const field of [grid, above, below])
    field.addEventListener("input", schedule);

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(fence.value);
      say("펜스를 복사했다");
    } catch {
      fence.select();
      say("복사하지 못했다 — 직접 고르면 된다");
    }
  });

  reset.addEventListener("click", () => {
    if (!tableBox.hidden) sourceTab.click();
    grid.value = starterFor(typeSelect.value);
    schedule();
  });

  showType();
  restore();
  bind(root);
  draw();
})();
