import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { renderMarkdown } from "../render/index.mjs";
import { renderChartDocument } from "../render/chart/document.mjs";
import { parseEditableGrid, serializeEditableGrid, addEditableColumn, addEditableRow } from "../chart-grid.mjs";
import { chartDocuments } from "../site/chart-documents.mjs";
import { chartDocumentPage } from "../site/chart-document-editor.mjs";
import { chartPage } from "../site/chart-editor.mjs";

const sample = () => ({
  version: 1,
  caption: "{#fig:ssi} 과학 쟁점 자료",
  note: "자료: 조사",
  datasets: { survey: { rows: [
    { year: 2023, estimate: 4, low: 3, high: 5, support: 30 },
    { year: 2024, estimate: 7, low: 6, high: 8, support: 45 },
    { year: 2025, estimate: 9, low: 8, high: 10, support: 57 },
  ] } },
  layout: { rows: ["trend", "opinion"], shareX: ["trend", "opinion"] },
  panels: {
    trend: {
      title: "측정값", x: { field: "year", label: "연도" }, y: { label: "점수" },
      layers: [
        { type: "line", dataset: "survey", x: "year", y: "estimate", label: "평균" },
        { type: "errorbar", dataset: "survey", x: "year", y: "estimate",
          low: "low", high: "high" },
        { type: "rule", x: 2024, label: "정책 발표" },
      ],
    },
    opinion: {
      x: { field: "year" }, y: { label: "찬성률" },
      layers: [{ type: "bar", dataset: "survey", x: "year", y: "support" }],
    },
  },
});

test("복합 그림은 공통 x축, 여러 층, 패널, 자료표를 한 SVG에 담는다", () => {
  const source = sample();
  const html = renderMarkdown("```chart {document}\n" +
    JSON.stringify(source) + "\n```");
  assert.match(html, /<figure class="chart" id="fig-ssi">/);
  assert.equal((html.match(/class="chart-svg"/g) || []).length, 1);
  assert.match(html, /chart-error/);
  assert.match(html, /chart-bar/);
  assert.match(html, /정책 발표/);
  assert.match(html, /<table class="chart-data">/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test("파일 참조와 인라인 문서는 같은 렌더러를 쓴다", () => {
  const source = sample();
  const options = { resolve: (path) => path === "data/charts/ssi.json"
    ? JSON.stringify(source) : null };
  const html = renderMarkdown("```chart {spec=data/charts/ssi.json}\n```", options);
  assert.match(html, /정책 발표/);
  assert.throws(() => renderMarkdown(
    "```chart {spec=..\/refs.bib}\n```", options),
  /data\/charts/);
});

test("CSV 열과 제한된 자료 변환을 쓸 수 있다", () => {
  const source = sample();
  source.datasets.survey = { src: "data/ssi.csv" };
  source.transforms = [
    { dataset: "survey", op: "moving-average", column: "estimate", as: "smooth", window: 2 },
    { dataset: "survey", op: "cumulative", column: "support", as: "total" },
    { dataset: "survey", op: "ratio", numerator: "low", denominator: "high", as: "ratio" },
  ];
  source.panels.trend.layers[0].y = "smooth";
  const html = renderChartDocument(source, (text) => text, 0, {
    resolve: () => "year,estimate,low,high,support\n2023,4,3,5,30\n2024,7,6,8,45\n2025,9,8,10,57",
  });
  assert.match(html, /<th>smooth<\/th>/);
  assert.match(html, /<th>total<\/th>/);
  assert.match(html, /<th>ratio<\/th>/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test("신뢰구간 띠·스템·오른쪽 축을 겹쳐 그린다", () => {
  const source = sample();
  source.panels.trend.layers = [
    { type: "band", dataset: "survey", x: "year", y: "estimate",
      low: "low", high: "high", label: "신뢰구간" },
    { type: "line", dataset: "survey", x: "year", y: "estimate", label: "추정값" },
    { type: "stem", dataset: "survey", x: "year", y: "support", axis: "right" },
  ];
  source.panels.trend.y2 = { label: "지지율", limits: [0, 100] };
  const html = renderChartDocument(source, String);
  assert.match(html, /class="chart-area/);
  assert.match(html, /신뢰구간/);
  assert.match(html, /지지율/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test("나란한 공유 패널은 각자 가로축 눈금을 보여 준다", () => {
  const source = sample();
  source.layout = { grid: [["trend", "opinion"]], shareX: ["trend", "opinion"] };
  const html = renderChartDocument(source, String);
  assert.equal((html.match(/>2023<\/text>/g) || []).length, 2);
});

test("외부 자료는 data 아래의 CSV·TSV로 제한한다", () => {
  const source = sample();
  source.datasets.survey = { src: "../refs.bib" };
  assert.throws(() => renderChartDocument(source, String, 0, { resolve: () => "secret" }),
    /data\/ 아래/);
});

test("로그축에서 0 이하 좌표와 잘못된 범위를 그리지 않는다", () => {
  const source = sample();
  source.panels.trend.x = { scale: "log", limits: [1, 10000] };
  const html = renderChartDocument(source, String);
  assert.doesNotMatch(html, /NaN|Infinity/);
  source.panels.trend.x.limits = [-1, 10000];
  assert.throws(() => renderChartDocument(source, String), /양수여야 한다/);
});

test("잘못된 열·배치·변환을 조용히 버리지 않는다", () => {
  const missing = sample();
  missing.panels.trend.layers[0].y = "absent";
  assert.throws(() => renderChartDocument(missing, String), /없는 열 absent/);
  const layout = sample();
  layout.layout.grid = [["trend", "opinion"], ["opinion", "trend"]];
  assert.throws(() => renderChartDocument(layout, String), /직사각형/);
  const unsafe = sample();
  unsafe.transforms = [{ dataset: "survey", op: "eval", as: "bad", column: "estimate" }];
  assert.throws(() => renderChartDocument(unsafe, String), /지원하지 않는 자료 변환/);
});

test("그래프 표 편집은 행·점 속성과 일반 중괄호를 보존한다", () => {
  const source = "| 연도 | 2023 | 2024 |\n" +
    "| 국내 | 1 {label=시작, guide} | 2 | {marker=circle}\n" +
    "| 설명 | 글 {일반} | x\\|y |";
  const model = parseEditableGrid(source);
  assert.equal(model.rows[1].attrs, "marker=circle");
  assert.equal(model.rows[1].cells[1].attrs, "label=시작, guide");
  assert.equal(model.rows[2].cells[1].value, "글 {일반}");
  assert.equal(model.rows[2].cells[2].value, "x|y");
  assert.deepEqual(parseEditableGrid(serializeEditableGrid(model)), model);
  addEditableRow(model);
  addEditableColumn(model);
  assert.equal(model.rows.at(-1).cells.length, 4);
  assert.throws(() => parseEditableGrid("| a | b |\n알 수 없는 줄"), /줄 2/);
});

test("개발용 그림 편집 화면에 자료·패널·층·표·JSON 조작이 있다", () => {
  const html = chartDocumentPage();
  for (const key of ["doc-save", "add-dataset", "add-panel", "add-layer",
    "doc-table", "doc-json", "add-transform", "layout-grid"])
    assert.match(html, new RegExp("data-" + key), key);
  assert.match(chartPage(), /href="\/write\/chart\/document\/"/);
});

test("그림 문서는 안전한 이름으로 저장하고 충돌을 막는다", async () => {
  const root = await mkdtemp(join(tmpdir(), "chart-document-"));
  try {
    const store = chartDocuments(root);
    const source = JSON.stringify(sample());
    const first = await store.save({ name: "ssi", source, revision: "" });
    assert.equal((await store.load("ssi")).source, source);
    await assert.rejects(store.save({ name: "ssi", source, revision: "" }), /다른 곳에서 바뀌었다/);
    await assert.rejects(store.load("../refs"), /이름은/);
    await assert.rejects(store.save({ name: "bad", source: "{}", revision: "" }), /version/);
    const bad = sample();
    bad.panels.trend.layers[0].y = "missing";
    await assert.rejects(store.save({ name: "bad", source: JSON.stringify(bad), revision: "" }),
      /그림을 그릴 수 없다/);
    const second = await store.save({ name: "ssi", source, revision: first.revision });
    assert.equal(second.path, "data/charts/ssi.json");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
