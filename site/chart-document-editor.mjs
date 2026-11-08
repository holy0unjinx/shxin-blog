// Development-only controls for a multi-panel chart document.
export function chartDocumentPage() {
  return '<div class="chart-document-edit">' +
    '<aside class="chart-doc-rail">' +
    '<p><a href="/write/chart/">← 단일 그래프</a> · <a href="/write/">글 쓰기</a></p>' +
    '<label>문서 이름<input data-doc-name value="ssi-example" spellcheck="false"></label>' +
    '<div class="chart-doc-actions"><button type="button" data-doc-load>불러오기</button>' +
    '<button type="button" data-doc-save>저장</button></div>' +
    '<p class="chart-field-note">저장 위치: data/charts/이름.json</p>' +
    '<details class="chart-group" open><summary>자료</summary>' +
    '<div class="chart-doc-actions"><button type="button" data-add-dataset>자료 추가</button>' +
    '<button type="button" data-remove-dataset>자료 삭제</button></div>' +
    '<select data-dataset-list aria-label="자료 선택"></select>' +
    '<label>자료 이름<input data-dataset-name spellcheck="false"></label>' +
    '<label>CSV/TSV 경로<input data-dataset-src placeholder="data/ssi.csv" spellcheck="false"></label>' +
    '<p class="chart-field-note">경로를 비우면 아래 표의 값을 쓴다. 표는 TSV 붙여넣기를 지원한다.</p>' +
    '<div class="chart-doc-actions"><button type="button" data-add-data-row>행 추가</button>' +
    '<button type="button" data-add-data-column>열 추가</button></div>' +
    '</details>' +
    '<details class="chart-group" open><summary>패널과 층</summary>' +
    '<div class="chart-doc-actions"><button type="button" data-add-panel>패널 추가</button>' +
    '<button type="button" data-add-layer>층 추가</button></div>' +
    '<select data-panel-list aria-label="패널 선택"></select>' +
    '<label>패널 제목<input data-panel-title></label>' +
    '<label>가로축 이름<input data-panel-x-label></label>' +
    '<label>세로축 이름<input data-panel-y-label></label>' +
    '<label>오른쪽 축 이름<input data-panel-y2-label></label>' +
    '<label>가로축 범위<input data-panel-x-limits placeholder="0:100"></label>' +
    '<label>세로축 범위<input data-panel-y-limits placeholder="0:100"></label>' +
    '<label>오른쪽 축 범위<input data-panel-y2-limits placeholder="0:100"></label>' +
    '<label><input type="checkbox" data-panel-x-log> 가로 로그축</label>' +
    '<label><input type="checkbox" data-panel-y-log> 세로 로그축</label>' +
    '<label><input type="checkbox" data-panel-y2-log> 오른쪽 로그축</label>' +
    '<label><input type="checkbox" data-share-x> 패널끼리 가로축 공유</label>' +
    '<label>패널 배치 (행은 ;, 열은 |)<input data-layout-grid placeholder="trend; opinion"></label>' +
    '<select data-layer-list aria-label="층 선택"></select>' +
    '<label>층 종류<select data-layer-type><option>line</option><option>step</option>' +
    '<option>area</option><option>scatter</option><option>bar</option>' +
    '<option>errorbar</option><option>band</option><option>stem</option>' +
    '<option>rule</option><option>text</option></select></label>' +
    '<label>층 이름<input data-layer-label></label>' +
    '<label>자료<select data-layer-dataset></select></label>' +
    '<label>x 열 / 좌표<input data-layer-x></label>' +
    '<label>y 열 / 좌표<input data-layer-y></label>' +
    '<label>하한 열<input data-layer-low></label>' +
    '<label>상한 열<input data-layer-high></label>' +
    '<label>선 굵기<input data-layer-width inputmode="decimal" placeholder="1.6"></label>' +
    '<label>점 크기<input data-layer-size inputmode="decimal" placeholder="7"></label>' +
    '<label>면 명도<input data-layer-shade inputmode="numeric" placeholder="1~6"></label>' +
    '<label>주석 좌표<select data-layer-coordinate><option value="data">자료 좌표</option>' +
    '<option value="panel">패널 비율(0~1)</option></select></label>' +
    '<label>선 모양<select data-layer-dash><option value="">자동</option><option>solid</option>' +
    '<option>dashed</option><option>dotted</option><option>dashdot</option>' +
    '<option>longdash</option><option>dashdotdot</option></select></label>' +
    '<label>마커<select data-layer-marker><option value="">자동</option><option>none</option>' +
    '<option>circle</option><option>triangle</option><option>square</option>' +
    '<option>diamond</option><option>plus</option><option>cross</option>' +
    '<option>triangle-down</option><option>star</option></select></label>' +
    '<label>면<select data-layer-fill><option value="">기본</option><option>shade</option>' +
    '<option>hatch</option><option>none</option></select></label>' +
    '<label>축<select data-layer-axis><option value="left">왼쪽</option>' +
    '<option value="right">오른쪽</option></select></label>' +
    '<div class="chart-doc-actions"><button type="button" data-remove-layer>층 삭제</button>' +
    '<button type="button" data-remove-panel>패널 삭제</button></div>' +
    '</details>' +
    '<details class="chart-group"><summary>자료 변환</summary>' +
    '<label>자료<select data-transform-dataset></select></label>' +
    '<label>종류<select data-transform-op><option value="moving-average">이동 평균</option>' +
    '<option value="cumulative">누적 합계</option><option value="ratio">비율</option></select></label>' +
    '<label>원본 열<input data-transform-column></label>' +
    '<label>새 열 이름<input data-transform-as></label>' +
    '<label>이동 평균 구간<input data-transform-window value="3"></label>' +
    '<label>분자 열<input data-transform-numerator></label>' +
    '<label>분모 열<input data-transform-denominator></label>' +
    '<button type="button" data-add-transform>변환 추가</button>' +
    '<ul data-transform-list></ul></details>' +
    '</aside>' +
    '<section class="chart-doc-source">' +
    '<label>그림 제목<input data-doc-caption placeholder="그림 1. 결과 비교"></label>' +
    '<label>자료 출처<input data-doc-note placeholder="자료: 조사 결과"></label>' +
    '<div class="chart-doc-tabs"><button type="button" data-doc-table-tab>자료표</button>' +
    '<button type="button" data-doc-json-tab>문서 JSON</button></div>' +
    '<div class="chart-doc-table-wrap" data-doc-table-wrap><table data-doc-table></table></div>' +
    '<textarea data-doc-json class="write-text" spellcheck="false" hidden></textarea>' +
    '<label>글에 붙일 문법<textarea data-doc-fence class="write-text" readonly></textarea></label>' +
    '</section>' +
    '<section class="chart-preview"><div class="chart-preview-scroll">' +
    '<iframe class="chart-frame" src="/write/frame/" title="복합 그래프 미리보기" sandbox="allow-same-origin"></iframe>' +
    '</div></section>' +
    '<p class="chart-status" data-doc-status role="status"></p></div>';
}
