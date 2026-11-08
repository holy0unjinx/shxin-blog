// dev 전용 그래프 편집기의 마크업과 속성 목록.
//
// 이 파일은 순수하다 — 파일도 DOM도 건드리지 않는다. 글 편집기와 같은 이유다:
// 목록 하나하나를 시험이 실제로 렌더해 볼 수 있고, 문법이 바뀌었는데 목록이
// 그대로면 시험이 깨진다.
//
// 속성의 이름과 값은 여기서 새로 적지 않고 렌더러가 쓰는 집합(TYPES·DASH·
// MARKER)을 그대로 가져온다. 문서를 베껴 적으면 문법이 바뀔 때 둘이 어긋나고,
// 편집기가 쓰는 사람에게 거짓말을 하게 된다.

import { esc } from "../render/index.mjs";
import { DASH, MARKER, TYPES } from "../render/chart/parse.mjs";

/**
 * 타입마다 격자를 읽는 방식과 고유 속성.
 *
 * `reading`은 SYNTAX.md의 네 방식이다. C만 주의하면 된다 — 표본 자료에는
 * 계열이 공유하는 x가 없으므로 첫 행도 x축이 아니다.
 */
export const TYPE_INFO = [
  { name: "line", reading: "A·B", own: ["marker", "dash"] },
  { name: "step", reading: "A", own: ["where"] },
  { name: "area", reading: "A", own: ["fill-to"] },
  { name: "stackplot", reading: "A", own: [] },
  { name: "scatter", reading: "A·B", own: ["marker", "width"] },
  { name: "errorbar", reading: "A", own: ["role"] },
  { name: "stem", reading: "A", own: [] },
  { name: "bar", reading: "A", own: ["stacked", "bar-width"] },
  { name: "barh", reading: "A", own: ["stacked", "bar-width"] },
  { name: "hist", reading: "C", own: ["bins", "density", "cumulative"] },
  { name: "broken_barh", reading: "D", own: ["lane-height"] },
  { name: "box", reading: "C", own: ["whisker", "outliers", "horizontal"] },
  { name: "violin", reading: "C", own: ["bw", "horizontal"] },
  { name: "ecdf", reading: "C", own: ["complementary"] },
];

export const READINGS = {
  "A·B": "1행이 x축, 이후 각 행이 한 계열. {role=x} 행을 두면 계열마다 x를 따로 준다.",
  A: "1행이 x축, 이후 각 행이 한 계열.",
  C: "모든 행이 원자료 표본이다. 1행도 x축이 아니다.",
  D: "각 행이 한 레인, 칸은 시작:길이.",
};

const choice = (key, values, help) => ({
  key,
  kind: "choice",
  values: [...values],
  help,
});

/**
 * 도표 자리에 쓰는 속성. 펜스 첫 줄의 `{...}`로 나간다.
 *
 * kind는 넷이다. text는 글자, number는 수, choice는 정해진 값 하나,
 * flag는 이름만 적으면 켜지고 `=no`면 꺼지는 것.
 */
export const FIGURE_GROUPS = [
  {
    name: "축",
    fields: [
      { key: "x-label", kind: "text", help: "가로축 이름. 생략하면 1행 첫 칸." },
      { key: "y-label", kind: "text", help: "세로축 이름." },
      { key: "y2-label", kind: "text", help: "오른쪽 축 이름. {axis=right} 계열이 있을 때만 나온다." },
      choice("x-scale", ["log"], "로그축. 0 이하 값은 도메인에서 빠진다."),
      choice("y-scale", ["log"], "로그축. 0 이하 값은 도메인에서 빠진다."),
      { key: "x-lim", kind: "text", help: "범위 고정. 0:100 꼴." },
      { key: "y-lim", kind: "text", help: "범위 고정. 0:100 꼴." },
      { key: "x-tick-rotate", kind: "number", help: "x 눈금 글자를 기울인다. 45 등." },
    ],
  },
  {
    name: "모양",
    fields: [
      { key: "aspect", kind: "text", help: "가로÷세로. 수 또는 4/3. 기본 4/3." },
      choice("orient", ["columns"], "격자를 전치해 열을 계열로 읽는다."),
      { key: "legend", kind: "offFlag", help: "범례를 끈다." },
      { key: "grid", kind: "offFlag", help: "격자선을 끈다." },
      { key: "hover", kind: "offFlag", help: "가리켰을 때 나오는 말풍선을 끈다." },
      { key: "table", kind: "flag", help: "스크린 리더용 숨은 자료표. A·D는 기본 켬, C는 기본 끔." },
    ],
  },
  {
    name: "계열 기본값",
    fields: [
      choice("dash", DASH, "선 모양. none이면 선을 그리지 않아 마커만 남는다."),
      choice("marker", MARKER, "점 모양."),
      { key: "shade", kind: "number", help: "면 명도 1~6." },
      choice("fill", ["shade", "hatch", "none"], "면을 명도로 칠할지 빗금으로 칠할지."),
      { key: "width", kind: "number", help: "scatter의 마커 크기." },
    ],
  },
];

/** 타입 고유 속성. 그 타입을 골랐을 때만 선다. */
export const OWN_FIELDS = {
  where: choice("where", ["post", "pre", "mid"], "계단이 꺾이는 자리. 기본 post."),
  "fill-to": { key: "fill-to", kind: "text", help: "어느 계열까지 채울지. 생략하면 0까지." },
  stacked: { key: "stacked", kind: "flag", help: "막대를 쌓는다." },
  "bar-width": { key: "bar-width", kind: "number", help: "막대 폭." },
  bins: { key: "bins", kind: "text", help: "20 또는 0:100:10." },
  density: { key: "density", kind: "flag", help: "빈도 대신 밀도로." },
  cumulative: { key: "cumulative", kind: "flag", help: "누적으로." },
  "lane-height": { key: "lane-height", kind: "number", help: "레인 높이." },
  whisker: { key: "whisker", kind: "number", help: "수염 길이. 기본 1.5." },
  outliers: { key: "outliers", kind: "offFlag", help: "바깥값을 그리지 않는다." },
  horizontal: { key: "horizontal", kind: "flag", help: "눕힌다." },
  bw: { key: "bw", kind: "number", help: "커널 폭. 생략하면 Silverman." },
  complementary: { key: "complementary", kind: "flag", help: "1에서 뺀 값으로." },
  marker: choice("marker", MARKER, "점 모양."),
  dash: choice("dash", DASH, "선 모양."),
  width: { key: "width", kind: "number", help: "마커 크기." },
  role: { key: "role", kind: "note", help: "오차 행은 행 속성에 {role=error} 등을 적는다." },
};

/** 행(계열) 자리에 쓰는 속성. 행의 마지막 `|` 뒤에 적는다. */
export const SERIES_FIELDS = [
  choice("dash", DASH, "선 모양."),
  choice("marker", MARKER, "점 모양."),
  { key: "shade", kind: "number", help: "면 명도 1~6." },
  choice("fill", ["shade", "hatch", "none"], "면을 칠하는 방법."),
  { key: "fill-to", kind: "text", help: "area에서 바닥이 될 계열 이름." },
  choice("axis", ["left", "right"], "오른쪽 축에 붙인다."),
  choice("role", ["value", "x", "error", "error-low", "error-high"], "그 행이 값인지 x인지 오차인지."),
  { key: "width", kind: "number", help: "마커 크기." },
];

/** 타입마다 처음 세워 주는 격자. 읽는 방식이 다르면 모양도 달라야 한다. */
export const STARTER_GRIDS = {
  series:
    "| 연도 | 2023 | 2024 | 2025 |\n" +
    "| 국내 |  1.2 |  3.4 |  5.6 | {marker=circle}\n" +
    "| 해외 |  0.8 |  2.1 |  4.9 | {dash=dashed}",
  samples:
    "| 대조군 | 12 | 15 | 14 | 19 | 13 |\n" +
    "| 실험군 | 22 | 25 | 41 | 24 | 23 |",
  spans: "| 설계 | 0:3 | 6:2 |\n| 구현 | 3:4 |",
};

/** 타입이 어느 격자를 쓰는지. 방식 C·D만 따로 간다. */
export function starterFor(type) {
  if (type === "broken_barh") return STARTER_GRIDS.spans;
  if (["hist", "box", "violin", "ecdf"].includes(type)) return STARTER_GRIDS.samples;
  return STARTER_GRIDS.series;
}

/** 한 줄짜리 펜스. 편집기가 미리보기로 보내는 것이 이 글이다. */
export function fenceOf({ type = "line", attrs = {}, grid = "", above = "", below = "" }) {
  const head = Object.entries(attrs)
    .filter(([, value]) => value !== "" && value !== undefined)
    .map(([key, value]) => (value === true ? key : `${key}=${value}`));
  const brace = [`type=${type}`, ...head].join(", ");
  return [
    "```chart {" + brace + "}",
    above ? `: ${above}` : "",
    grid,
    below ? `: ${below}` : "",
    "```",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function control(field) {
  const name = esc(field.key);
  const help = esc(field.help || "");
  const label = `<span class="chart-field-name">${name}</span>`;
  if (field.kind === "choice")
    return (
      `<label class="chart-field" title="${help}">${label}` +
      `<select data-attr="${name}"><option value="">(기본)</option>` +
      field.values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("") +
      `</select></label>`
    );
  if (field.kind === "flag" || field.kind === "offFlag")
    return (
      `<label class="chart-field chart-field-flag" title="${help}">` +
      `<input type="checkbox" data-attr="${name}" data-kind="${field.kind}">${label}</label>`
    );
  if (field.kind === "note")
    return `<p class="chart-field-note">${help}</p>`;
  return (
    `<label class="chart-field" title="${help}">${label}` +
    `<input type="${field.kind === "number" ? "text" : "text"}" inputmode="${
      field.kind === "number" ? "decimal" : "text"
    }" data-attr="${name}" placeholder=""></label>`
  );
}

function group(name, fields) {
  return (
    `<details class="chart-group" open><summary>${esc(name)}</summary>` +
    `<div class="chart-fields">${fields.map(control).join("")}</div></details>`
  );
}

/** 개발 서버에서만 내보내는 그래프 편집기. */
export function chartPage() {
  const types = TYPE_INFO.map(
    (info) =>
      `<option value="${esc(info.name)}" data-reading="${esc(info.reading)}">${esc(info.name)}</option>`,
  ).join("");

  const data = {
    types: TYPE_INFO,
    readings: READINGS,
    starters: STARTER_GRIDS,
    seriesFields: SERIES_FIELDS,
    ownFields: OWN_FIELDS,
  };

  return (
    `<div class="chart-edit">` +
    `<aside class="chart-rail">` +
    `<div class="chart-rail-head"><a href="/write/">← 글 쓰기</a> · <a href="/write/chart/document/">복합 그림</a></div>` +
    `<label class="chart-field chart-type"><span class="chart-field-name">type</span>` +
    `<select data-chart-type>${types}</select></label>` +
    `<p class="chart-reading" data-reading-help></p>` +
    `<div data-own-fields></div>` +
    FIGURE_GROUPS.map((entry) => group(entry.name, entry.fields)).join("") +
    `<details class="chart-group"><summary>행 속성</summary>` +
    `<p class="chart-field-note">행의 마지막 <code>|</code> 뒤에 <code>{…}</code>로 적는다. ` +
    `계열에 쓴 값이 도표에 쓴 값을 이긴다.</p>` +
    `<div class="chart-fields">${SERIES_FIELDS.map((field) =>
      `<p class="chart-field-note"><code>${esc(field.key)}</code> — ${esc(field.help)}${
        field.kind === "choice" ? ` (${field.values.join(" · ")})` : ""
      }</p>`,
    ).join("")}</div></details>` +
    `<details class="chart-group"><summary>점 속성</summary>` +
    `<p class="chart-field-note">칸 내용의 맨 앞이나 맨 뒤에 적는다.</p>` +
    `<p class="chart-field-note"><code>label</code> — 그 점 하나에 붙는 주석(공백 없이).</p>` +
    `<p class="chart-field-note"><code>guide</code> — 그 점에서 두 축으로 점선 수선.</p>` +
    `</details>` +
    `</aside>` +
    `<section class="chart-source">` +
    `<div class="chart-bar">` +
    `<label class="chart-cap">위 캡션<input type="text" data-cap-above placeholder="그림 1. 제목 | n=120"></label>` +
    `<label class="chart-cap">아래 주석<input type="text" data-cap-below placeholder="자료: 내부 배포"></label>` +
    `<button type="button" class="chart-copy">펜스 복사</button>` +
    `<button type="button" class="chart-reset">처음 격자</button>` +
    `</div>` +
    `<label class="chart-grid-label" for="chart-grid">자료 격자</label>` +
    `<div class="chart-bar chart-grid-tools"><button type="button" data-grid-source>원본</button>` +
    `<button type="button" data-grid-table>칸 편집</button>` +
    `<button type="button" data-grid-row hidden>행 추가</button>` +
    `<button type="button" data-grid-column hidden>열 추가</button>` +
    `<button type="button" data-grid-undo hidden>되돌리기</button>` +
    `<button type="button" data-grid-redo hidden>다시 실행</button></div>` +
    `<textarea id="chart-grid" class="write-text chart-grid" spellcheck="false"></textarea>` +
    `<div class="chart-table-editor" hidden><div class="chart-table-scroll" data-grid-sheet></div>` +
    `<label class="chart-grid-label">선택한 칸의 속성<input type="text" data-cell-attrs placeholder="label=..., guide"></label></div>` +
    `<label class="chart-grid-label" for="chart-fence">펜스 — 이대로 글에 붙여 넣는다</label>` +
    `<textarea id="chart-fence" class="write-text chart-fence" spellcheck="false" readonly></textarea>` +
    `</section>` +
    `<section class="chart-preview"><div class="chart-preview-scroll">` +
    `<iframe class="chart-frame" src="/write/frame/" title="그래프 미리보기" sandbox="allow-same-origin"></iframe>` +
    `</div></section>` +
    `<p class="chart-status" role="status"></p>` +
    `<script type="application/json" class="chart-data">${JSON.stringify(data).replace(
      /</g,
      "\\u003c",
    )}</script>` +
    `</div>`
  );
}

/** 편집기가 아는 타입이 렌더러가 그리는 타입과 같은지. 시험이 부른다. */
export const knownTypes = () => new Set(TYPE_INFO.map((info) => info.name));
export { TYPES };
