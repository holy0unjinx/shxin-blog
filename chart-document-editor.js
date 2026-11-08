// Dev-only editor for a versioned chart document. The server remains the
// single renderer for both preview and publication.
(() => {
  const root = document.querySelector(".chart-document-edit");
  if (!root) return;
  const $ = (name) => root.querySelector("[data-" + name + "]");
  const nameInput = $("doc-name");
  const status = $("doc-status");
  const frame = root.querySelector(".chart-frame");
  const json = $("doc-json");
  const tableWrap = $("doc-table-wrap");
  const table = $("doc-table");
  const fence = $("doc-fence");
  let doc = {
    version: 1,
    caption: "연도별 변화",
    note: "자료: 예시",
    datasets: {
      survey: { rows: [
        { year: 2023, estimate: 4, low: 3, high: 5, support: 30 },
        { year: 2024, estimate: 7, low: 6, high: 8, support: 45 },
        { year: 2025, estimate: 9, low: 8, high: 10, support: 57 },
      ] },
    },
    layout: { rows: ["trend"], shareX: [] },
    panels: {
      trend: {
        title: "측정값",
        x: { field: "year", label: "연도" },
        y: { label: "측정값" },
        layers: [
          { type: "line", dataset: "survey", x: "year", y: "estimate", label: "측정값" },
          { type: "errorbar", dataset: "survey", x: "year", y: "estimate",
            low: "low", high: "high" },
        ],
      },
    },
  };
  let dataset = "survey";
  let panel = "trend";
  let layerIndex = 0;
  let revision = "";
  let previewHtml = "";
  let timer = 0;
  let sent = 0;
  let shown = 0;

  function say(message) { status.textContent = message; }
  function addOption(select, value) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.append(option);
  }
  function fillSelect(select, choices, chosen) {
    select.replaceChildren();
    for (const choice of choices) addOption(select, choice);
    select.value = chosen;
  }
  function fields() { return Object.keys(doc.datasets[dataset]?.rows?.[0] || {}); }
  function selectedPanel() { return doc.panels[panel]; }
  function selectedLayer() { return selectedPanel()?.layers?.[layerIndex]; }
  function usable(value) {
    return value?.version === 1 && value.layout &&
      value.datasets && Object.keys(value.datasets).length &&
      value.panels && Object.values(value.panels).every((item) => item?.layers?.length) &&
      Object.keys(value.panels).length;
  }
  function value(name, next) {
    const element = $(name);
    if (next !== undefined) element.value = next ?? "";
    return element.value;
  }
  function limits(text) {
    const parts = String(text).split(":").map(Number);
    return parts.length === 2 && parts.every(Number.isFinite) && parts[0] < parts[1]
      ? parts : undefined;
  }
  function layoutText() {
    const grid = doc.layout.grid || doc.layout.rows.map((id) => [id]);
    return grid.map((row) => row.join(" | ")).join("; ");
  }
  function showPreview() {
    const paper = frame.contentDocument?.querySelector(".write-paper");
    if (paper) paper.innerHTML = previewHtml;
    if (frame.contentDocument)
      frame.contentDocument.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }
  frame.addEventListener("load", showPreview);
  new MutationObserver(showPreview).observe(document.documentElement,
    { attributes: true, attributeFilter: ["data-theme"] });

  function renderDataTable() {
    table.replaceChildren();
    const source = doc.datasets[dataset];
    if (source.src) {
      const caption = document.createElement("caption");
      caption.textContent = "CSV/TSV 파일을 사용 중이다. 파일의 값을 편집하려면 경로를 비우고 표에 붙여 넣는다.";
      table.append(caption);
      return;
    }
    if (!Array.isArray(source.rows)) source.rows = [{ x: "", y: "" }];
    const names = fields();
    const header = document.createElement("tr");
    for (const column of names) {
      const th = document.createElement("th");
      const input = document.createElement("input");
      input.value = column;
      input.setAttribute("aria-label", "열 이름");
      input.addEventListener("change", () => {
        const next = input.value.trim();
        if (!next || names.includes(next) && next !== column) {
          input.value = column;
          say("열 이름이 비었거나 중복됐다");
          return;
        }
        for (const row of source.rows) {
          row[next] = row[column];
          delete row[column];
        }
        refresh();
      });
      th.append(input);
      header.append(th);
    }
    table.append(header);
    source.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      for (const column of names) {
        const td = document.createElement("td");
        const input = document.createElement("input");
        input.value = row[column] ?? "";
        input.setAttribute("aria-label", (rowIndex + 1) + "행 " + column);
        input.addEventListener("input", () => {
          row[column] = input.value;
          changed();
        });
        input.addEventListener("paste", (event) => {
          const text = event.clipboardData?.getData("text/plain") || "";
          if (!text.includes("\t") && !text.includes("\n")) return;
          event.preventDefault();
          const matrix = text.trimEnd().split(/\r?\n/).map((line) => line.split("\t"));
          while (source.rows.length < rowIndex + matrix.length)
            source.rows.push(Object.fromEntries(names.map((name) => [name, ""])));
          const from = names.indexOf(column);
          matrix.forEach((line, y) => line.forEach((item, x) => {
            if (names[from + x]) source.rows[rowIndex + y][names[from + x]] = item;
          }));
          renderDataTable();
          changed();
        });
        td.append(input);
        tr.append(td);
      }
      const td = document.createElement("td");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.title = "자료 행 삭제";
      remove.addEventListener("click", () => {
        if (source.rows.length === 1) return;
        source.rows.splice(rowIndex, 1);
        renderDataTable();
        changed();
      });
      td.append(remove);
      tr.append(td);
      table.append(tr);
    });
  }

  function showControls() {
    if (!doc.datasets[dataset]) dataset = Object.keys(doc.datasets)[0];
    if (!doc.panels[panel]) panel = Object.keys(doc.panels)[0];
    const p = selectedPanel();
    layerIndex = Math.min(layerIndex, p.layers.length - 1);
    const layer = selectedLayer();
    fillSelect($("dataset-list"), Object.keys(doc.datasets), dataset);
    fillSelect($("layer-dataset"), Object.keys(doc.datasets), layer.dataset || dataset);
    fillSelect($("transform-dataset"), Object.keys(doc.datasets), dataset);
    fillSelect($("panel-list"), Object.keys(doc.panels), panel);
    fillSelect($("layer-list"), p.layers.map((item, index) =>
      (index + 1) + ". " + item.type + (item.label ? " — " + item.label : "")), "");
    $("layer-list").selectedIndex = layerIndex;
    value("dataset-name", dataset);
    value("dataset-src", doc.datasets[dataset].src || "");
    value("panel-title", p.title || "");
    value("panel-x-label", p.x?.label || "");
    value("panel-y-label", p.y?.label || "");
    value("panel-y2-label", p.y2?.label || "");
    value("panel-x-limits", p.x?.limits?.join(":") || "");
    value("panel-y-limits", p.y?.limits?.join(":") || "");
    value("panel-y2-limits", p.y2?.limits?.join(":") || "");
    $("panel-x-log").checked = p.x?.scale === "log";
    $("panel-y-log").checked = p.y?.scale === "log";
    $("panel-y2-log").checked = p.y2?.scale === "log";
    $("share-x").checked = (doc.layout.shareX || []).length > 0;
    value("layout-grid", layoutText());
    value("layer-type", layer.type);
    value("layer-label", layer.label || "");
    value("layer-x", layer.x || "");
    value("layer-y", layer.y || "");
    value("layer-low", layer.low || "");
    value("layer-high", layer.high || "");
    value("layer-width", layer.width || "");
    value("layer-size", layer.size || "");
    value("layer-shade", layer.shade || "");
    value("layer-coordinate", layer.coordinate || "data");
    value("layer-dash", layer.dash || "");
    value("layer-marker", layer.marker || "");
    value("layer-fill", layer.fill || "");
    value("layer-axis", layer.axis || "left");
    value("doc-caption", doc.caption || "");
    value("doc-note", doc.note || "");
    const transforms = $("transform-list");
    transforms.replaceChildren();
    (doc.transforms || []).forEach((step, index) => {
      const li = document.createElement("li");
      li.textContent = step.dataset + " · " + step.op + " → " + step.as + " ";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "삭제";
      button.addEventListener("click", () => {
        doc.transforms.splice(index, 1);
        refresh();
      });
      li.append(button);
      transforms.append(li);
    });
  }

  function refresh() {
    showControls();
    renderDataTable();
    changed();
  }
  function changed() {
    if (json.hidden) json.value = JSON.stringify(doc, null, 2);
    fence.value = "```chart {spec=data/charts/" + nameInput.value.trim() +
      ".json}\n```";
    try { localStorage.setItem("paper-blog-chart-document", JSON.stringify(doc)); }
    catch {}
    clearTimeout(timer);
    timer = setTimeout(draw, 250);
  }

  async function draw() {
    const mine = ++sent;
    const source = "```chart {document}\n" +
      JSON.stringify(doc) + "\n```";
    let answer;
    try {
      const response = await fetch("/api/render", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source }),
      });
      answer = await response.json();
    } catch (error) {
      if (mine > shown) say("미리보기 서버에 닿지 못했다 — " + error.message);
      return;
    }
    if (mine <= shown) return;
    shown = mine;
    if (!answer.ok) { say("그림 오류 — " + answer.message); return; }
    if (!/class="chart"/.test(answer.content)) {
      say("그림을 그리지 못했다. 자료와 층을 확인한다");
      return;
    }
    previewHtml = answer.content;
    showPreview();
    say("그림이 그려졌다");
  }

  $("dataset-list").addEventListener("change", () => { dataset = $("dataset-list").value; refresh(); });
  $("panel-list").addEventListener("change", () => { panel = $("panel-list").value; layerIndex = 0; refresh(); });
  $("layer-list").addEventListener("change", () => {
    layerIndex = $("layer-list").selectedIndex;
    refresh();
  });
  $("add-dataset").addEventListener("click", () => {
    let index = 1;
    while (doc.datasets["data" + index]) index++;
    dataset = "data" + index;
    doc.datasets[dataset] = { rows: [{ x: 1, y: 1 }, { x: 2, y: 2 }] };
    refresh();
  });
  $("remove-dataset").addEventListener("click", () => {
    if (Object.keys(doc.datasets).length < 2) { say("자료는 하나 이상 필요하다"); return; }
    if (Object.values(doc.panels).some((p) => p.layers.some((layer) => layer.dataset === dataset)) ||
        (doc.transforms || []).some((step) => step.dataset === dataset)) {
      say("이 자료를 사용하는 층이나 변환을 먼저 지운다");
      return;
    }
    delete doc.datasets[dataset];
    dataset = Object.keys(doc.datasets)[0];
    refresh();
  });
  $("dataset-name").addEventListener("change", () => {
    const next = value("dataset-name").trim();
    if (!/^[a-z][a-z0-9_-]*$/i.test(next) || doc.datasets[next] && next !== dataset) {
      say("자료 이름이 비었거나 중복됐다");
      value("dataset-name", dataset);
      return;
    }
    doc.datasets[next] = doc.datasets[dataset];
    if (next !== dataset) delete doc.datasets[dataset];
    for (const p of Object.values(doc.panels))
      for (const l of p.layers) if (l.dataset === dataset) l.dataset = next;
    for (const t of doc.transforms || []) if (t.dataset === dataset) t.dataset = next;
    dataset = next;
    refresh();
  });
  $("dataset-src").addEventListener("change", () => {
    const source = value("dataset-src").trim();
    if (source) doc.datasets[dataset].src = source;
    else delete doc.datasets[dataset].src;
    refresh();
  });
  $("add-data-row").addEventListener("click", () => {
    const source = doc.datasets[dataset];
    if (source.src) return;
    source.rows.push(Object.fromEntries(fields().map((field) => [field, ""])));
    renderDataTable();
    changed();
  });
  $("add-data-column").addEventListener("click", () => {
    const source = doc.datasets[dataset];
    if (source.src) return;
    let index = 1;
    while (fields().includes("column" + index)) index++;
    for (const row of source.rows) row["column" + index] = "";
    renderDataTable();
    changed();
  });
  $("add-panel").addEventListener("click", () => {
    let index = 1;
    while (doc.panels["panel" + index]) index++;
    panel = "panel" + index;
    doc.panels[panel] = { title: "새 패널", x: {}, y: {},
      layers: [{ type: "line", dataset, x: fields()[0], y: fields()[1] }] };
    if (doc.layout.grid) doc.layout.grid.push([panel, ...doc.layout.grid[0].slice(1).map(() => ".")]);
    else doc.layout.rows.push(panel);
    if (doc.layout.shareX?.length) doc.layout.shareX.push(panel);
    layerIndex = 0;
    refresh();
  });
  $("remove-panel").addEventListener("click", () => {
    if (Object.keys(doc.panels).length < 2) return;
    delete doc.panels[panel];
    doc.layout.rows = doc.layout.rows?.filter((id) => id !== panel);
    if (doc.layout.grid) {
      doc.layout.grid = doc.layout.grid.map((row) => row.map((id) => id === panel ? "." : id))
        .filter((row) => row.some((id) => id !== "."));
    }
    doc.layout.shareX = (doc.layout.shareX || []).filter((id) => id !== panel);
    panel = Object.keys(doc.panels)[0];
    layerIndex = 0;
    refresh();
  });
  $("add-layer").addEventListener("click", () => {
    selectedPanel().layers.push({ type: "line", dataset, x: fields()[0], y: fields()[1] });
    layerIndex = selectedPanel().layers.length - 1;
    refresh();
  });
  $("remove-layer").addEventListener("click", () => {
    if (selectedPanel().layers.length < 2) return;
    selectedPanel().layers.splice(layerIndex, 1);
    layerIndex = Math.max(0, layerIndex - 1);
    refresh();
  });
  for (const [field, key] of [
    ["layer-type", "type"], ["layer-label", "label"], ["layer-dataset", "dataset"],
    ["layer-x", "x"], ["layer-y", "y"], ["layer-low", "low"],
    ["layer-high", "high"], ["layer-dash", "dash"], ["layer-marker", "marker"],
    ["layer-fill", "fill"], ["layer-axis", "axis"], ["layer-width", "width"],
    ["layer-size", "size"], ["layer-shade", "shade"],
    ["layer-coordinate", "coordinate"],
  ]) $(field).addEventListener("change", () => {
    selectedLayer()[key] = value(field).trim();
    refresh();
  });
  for (const [field, key] of [
    ["panel-title", "title"], ["panel-x-label", "x.label"], ["panel-y-label", "y.label"],
    ["panel-y2-label", "y2.label"],
  ]) $(field).addEventListener("change", () => {
    if (key.includes(".")) {
      const [axis, property] = key.split(".");
      (selectedPanel()[axis] ||= {})[property] = value(field).trim();
    }
    else selectedPanel()[key] = value(field).trim();
    refresh();
  });
  for (const axis of ["x", "y", "y2"]) {
    $("panel-" + axis + "-log").addEventListener("change", () => {
      (selectedPanel()[axis] ||= {}).scale =
        $("panel-" + axis + "-log").checked ? "log" : "linear";
      refresh();
    });
    $("panel-" + axis + "-limits").addEventListener("change", () => {
      const limit = limits(value("panel-" + axis + "-limits"));
      if (limit) (selectedPanel()[axis] ||= {}).limits = limit;
      else if (selectedPanel()[axis]) delete selectedPanel()[axis].limits;
      refresh();
    });
  }
  $("share-x").addEventListener("change", () => {
    doc.layout.shareX = $("share-x").checked ? Object.keys(doc.panels) : [];
    refresh();
  });
  $("layout-grid").addEventListener("change", () => {
    const rows = value("layout-grid").split(";").map((row) => row.split("|").map((id) => id.trim()));
    if (rows.some((row) => row.some((id) => id !== "." && !doc.panels[id]))) {
      say("배치에 없는 패널 이름이 있다");
      return;
    }
    doc.layout.grid = rows;
    delete doc.layout.rows;
    refresh();
  });
  $("add-transform").addEventListener("click", () => {
    const step = { dataset: value("transform-dataset"), op: value("transform-op"),
      as: value("transform-as").trim(), column: value("transform-column").trim() };
    if (!step.as) { say("새 열 이름이 필요하다"); return; }
    if (step.op === "moving-average") step.window = Number(value("transform-window"));
    if (step.op === "ratio") {
      step.numerator = value("transform-numerator").trim();
      step.denominator = value("transform-denominator").trim();
      delete step.column;
    }
    (doc.transforms ||= []).push(step);
    refresh();
  });
  for (const [field, key] of [["doc-caption", "caption"], ["doc-note", "note"]])
    $(field).addEventListener("input", () => { doc[key] = value(field); changed(); });
  nameInput.addEventListener("input", () => { revision = ""; changed(); });
  $("doc-table-tab").addEventListener("click", () => {
    if (!json.hidden) {
      try {
        const parsed = JSON.parse(json.value);
        if (!usable(parsed)) throw new Error("version, datasets, panels, layout이 필요하다");
        doc = parsed;
        dataset = Object.keys(doc.datasets)[0];
        panel = Object.keys(doc.panels)[0];
        layerIndex = 0;
      } catch (error) { say("JSON 오류 — " + error.message); return; }
    }
    json.hidden = true;
    tableWrap.hidden = false;
    refresh();
  });
  $("doc-json-tab").addEventListener("click", () => {
    json.value = JSON.stringify(doc, null, 2);
    json.hidden = false;
    tableWrap.hidden = true;
  });
  json.addEventListener("input", () => {
    try {
      const parsed = JSON.parse(json.value);
      if (!usable(parsed)) throw new Error("version, datasets, panels, layout이 필요하다");
      doc = parsed;
      changed();
    } catch (error) { say("JSON 오류 — " + error.message); }
  });
  $("doc-load").addEventListener("click", async () => {
    const response = await fetch("/api/chart-document?name=" + encodeURIComponent(nameInput.value));
    const answer = await response.json();
    if (!answer.ok) { say(answer.message); return; }
    try {
      doc = JSON.parse(answer.source);
      revision = answer.revision;
      dataset = Object.keys(doc.datasets)[0];
      panel = Object.keys(doc.panels)[0];
      layerIndex = 0;
      refresh();
      say("그림을 불러왔다");
    } catch (error) { say("저장된 JSON 오류 — " + error.message); }
  });
  $("doc-save").addEventListener("click", async () => {
    if (!json.hidden) {
      try {
        const parsed = JSON.parse(json.value);
        if (!usable(parsed)) throw new Error("version, datasets, panels, layout이 필요하다");
        doc = parsed;
      } catch (error) { say("JSON 오류 — " + error.message); return; }
    }
    const response = await fetch("/api/chart-document", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nameInput.value, source: JSON.stringify(doc, null, 2), revision }),
    });
    const answer = await response.json();
    if (!answer.ok) { say(answer.message); return; }
    revision = answer.revision;
    say("저장했다 — " + answer.path);
  });
  try {
    const saved = JSON.parse(localStorage.getItem("paper-blog-chart-document") || "null");
    if (usable(saved)) doc = saved;
  } catch {}
  dataset = Object.keys(doc.datasets)[0];
  panel = Object.keys(doc.panels)[0];
  refresh();
})();
