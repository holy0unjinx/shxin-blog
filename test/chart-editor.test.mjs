// 그래프 편집기가 문법에 대해 거짓말을 하지 않는지.
//
// 이 편집기의 값어치는 SYNTAX.md를 열지 않고도 쓸 수 있다는 데 있다. 그래서
// 가장 중요한 시험은 "편집기가 아는 것"과 "렌더러가 그리는 것"이 같은지다.
import assert from "node:assert/strict";
import test from "node:test";

import {
  FIGURE_GROUPS,
  OWN_FIELDS,
  READINGS,
  SERIES_FIELDS,
  STARTER_GRIDS,
  TYPE_INFO,
  chartPage,
  fenceOf,
  starterFor,
} from "../site/chart-editor.mjs";
import { DASH, MARKER, TYPES } from "../render/chart/parse.mjs";
import { renderMarkdown } from "../render/index.mjs";

test("편집기가 아는 타입이 렌더러가 그리는 타입과 같다", () => {
  assert.deepEqual(
    TYPE_INFO.map((info) => info.name).sort(),
    [...TYPES].sort(),
    "타입이 추가·삭제되었는데 편집기 목록이 그대로다",
  );
});

test("선 모양과 마커 목록이 렌더러의 것 그대로다", () => {
  const values = (key) => {
    for (const group of FIGURE_GROUPS)
      for (const field of group.fields)
        if (field.key === key) return field.values;
    return null;
  };
  assert.deepEqual(values("dash"), [...DASH]);
  assert.deepEqual(values("marker"), [...MARKER]);
});

test("타입마다 읽는 방식에 설명이 붙어 있다", () => {
  for (const info of TYPE_INFO)
    assert.ok(READINGS[info.reading], `${info.name}의 방식 ${info.reading}에 설명이 없다`);
});

test("타입 고유 속성에 손잡이가 다 있다", () => {
  for (const info of TYPE_INFO)
    for (const key of info.own)
      assert.ok(OWN_FIELDS[key], `${info.name}의 ${key}에 손잡이가 없다`);
});

test("격자는 읽는 방식에 맞는 것이 선다", () => {
  // 방식 C는 1행도 x축이 아니므로 머리 행이 있는 격자를 주면 안 된다.
  for (const type of ["hist", "box", "violin", "ecdf"])
    assert.equal(starterFor(type), STARTER_GRIDS.samples, type);
  assert.equal(starterFor("broken_barh"), STARTER_GRIDS.spans);
  for (const type of ["line", "bar", "scatter"])
    assert.equal(starterFor(type), STARTER_GRIDS.series, type);
});

test("만들어 낸 펜스가 실제로 그래프로 그려진다", () => {
  // 편집기가 내놓는 글이 렌더러를 통과하지 못하면 아무 쓸모가 없다.
  for (const info of TYPE_INFO) {
    const fence = fenceOf({ type: info.name, grid: starterFor(info.name) });
    const html = renderMarkdown(fence);
    assert.match(html, /<svg/, `${info.name}이 그려지지 않았다 — ${html.slice(0, 120)}`);
    assert.doesNotMatch(
      html,
      /class="code-block"/,
      `${info.name}이 코드 블록으로 떨어졌다`,
    );
  }
});

test("캡션 두 줄이 펜스의 제자리에 선다", () => {
  const fence = fenceOf({
    type: "line",
    grid: STARTER_GRIDS.series,
    above: "그림 1. 제목 | n=120",
    below: "자료: 내부 배포",
  });
  const lines = fence.split("\n");
  assert.match(lines[0], /^```chart \{type=line\}$/);
  assert.equal(lines[1], ": 그림 1. 제목 | n=120");
  assert.equal(lines.at(-2), ": 자료: 내부 배포");
  assert.equal(lines.at(-1), "```");
  const html = renderMarkdown(fence);
  assert.match(html, /n=120/);
  assert.match(html, /자료: 내부 배포/);
});

test("속성은 첫 줄의 중괄호로 나가고 플래그는 이름만 남는다", () => {
  const fence = fenceOf({
    type: "bar",
    attrs: { "y-label": "건수", stacked: true, legend: "no" },
    grid: STARTER_GRIDS.series,
  });
  assert.match(fence, /^```chart \{type=bar, y-label=건수, stacked, legend=no\}$/m);
  assert.match(renderMarkdown(fence), /<svg/);
});

test("페이지가 제 조각을 다 담는다", () => {
  const html = chartPage();
  assert.match(html, /<select data-chart-type>/);
  for (const info of TYPE_INFO)
    assert.match(html, new RegExp(`value="${info.name}"`), info.name);
  // 두 칸 모두 글 편집기의 입력칸 스타일(write-text)을 함께 쓴다.
  assert.match(html, /class="write-text chart-grid"/);
  assert.match(html, /class="write-text chart-fence"[^>]*\breadonly\b/);
  assert.match(html, /src="\/write\/frame\/"/);
  assert.match(html, /href="\/write\/"/);
  // 행·점 속성은 손잡이가 아니라 설명으로 선다. 격자에 직접 적는 것이다.
  for (const field of SERIES_FIELDS)
    assert.match(html, new RegExp(`<code>${field.key}</code>`), field.key);
  for (const key of ["label", "guide"])
    assert.match(html, new RegExp(`<code>${key}</code>`), key);
});

test("페이지에 심는 JSON이 마크업을 깨지 않는다", () => {
  assert.doesNotMatch(chartPage(), /<\/script><\/script>/);
  const json = chartPage().match(
    /<script type="application\/json" class="chart-data">([\s\S]*?)<\/script>/,
  )?.[1];
  assert.ok(json, "설정 JSON이 없다");
  assert.doesNotMatch(json, /</, "JSON 안의 <가 이스케이프되지 않았다");
  assert.ok(JSON.parse(json.replace(/\\u003c/g, "<")).types.length === TYPE_INFO.length);
});
