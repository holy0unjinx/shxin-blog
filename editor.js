// dev 전용 편집기. 나가는 빌드에는 이 파일이 들어가지 않는다.
//
// 미리보기를 여기서 그리지 않는 것이 이 파일의 유일한 중요한 결정이다.
// 원고는 서버로 보내고 서버가 빌드와 같은 함수로 조판해 돌려준다 — 자료
// 파일을 읽고, 그림 크기를 재고, 수식을 굽는 일이 전부 빌드와 같은 자리에서
// 일어나므로, 미리보기와 나갈 글이 어긋날 방법이 없다.

import { insertOldHangul, OLD_HANGUL_FINALS, OLD_HANGUL_KEYS } from "./old-hangul.mjs";
import { layoutPriorityTables } from "./table-priority.mjs";

(() => {
  const root = document.querySelector(".write");
  if (!root) return;

  const rail = root.querySelector(".write-rail");
  const text = root.querySelector(".write-text");
  const slug = root.querySelector(".write-slug");
  const frame = root.querySelector(".write-frame");
  const previewScroll = root.querySelector(".write-preview-scroll");
  const widthButtons = [...root.querySelectorAll("[data-preview-width]")];
  const status = root.querySelector(".write-status");
  const save = root.querySelector(".write-save");
  const load = root.querySelector(".write-load");
  const drafts = root.querySelector(".write-drafts");
  const refresh = root.querySelector(".write-refresh");
  const autosaveStatus = root.querySelector(".write-autosave-status");
  const fresh = root.querySelector(".write-new");
  const { starter, groups } = JSON.parse(
    root.querySelector(".write-snippets").textContent,
  );

  const STORE = "paper-blog-write";
  const SESSION_ID = "paper-blog-write-autosave-id";
  const WIDTH_STORE = "paper-blog-preview-width";
  const CARET = "$0";
  // randomUUID는 HTTPS가 아닌 개발 서버 주소에서 제공되지 않는 브라우저가 있다.
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  let autosaveId;
  try { autosaveId = sessionStorage.getItem(SESSION_ID) || newId(); }
  catch { autosaveId = newId(); }
  let pending = false;
  function useId(id) {
    autosaveId = id;
    try { sessionStorage.setItem(SESSION_ID, id); } catch { /* storage unavailable */ }
  }
  useId(autosaveId);

  // 프레임의 viewport가 실제 선택 폭이다. 본문 CSS의 @media도 이 폭을
  // 따르므로 좁은 화면의 그림·수식·글자 크기를 별도로 흉내 낼 필요가 없다.
  let previewHtml = "";
  function showPreview() {
    const doc = frame.contentDocument;
    const target = doc?.querySelector(".write-paper");
    if (!target) return;
    target.innerHTML = previewHtml;
    layoutPriorityTables(doc);
    doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }
  const boundFrames = new WeakSet();
  function frameReady() {
    showPreview();
    const doc = frame.contentDocument;
    if (!doc || boundFrames.has(doc)) return;
    boundFrames.add(doc);
    doc.addEventListener("click", (event) => {
      const link = event.target.closest?.("a[href]");
      if (link && !link.getAttribute("href").startsWith("#")) event.preventDefault();
    });
  }
  frame.addEventListener("load", frameReady);
  if (frame.contentDocument?.readyState === "complete") frameReady();
  new MutationObserver(() => {
    const doc = frame.contentDocument;
    if (doc) doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // iframe viewport는 고른 폭 그대로다. 칸이 더 좁으면 배율만 낮춰 맞춘다 —
  // width를 줄이면 @media가 바뀌어 768 미리보기가 아니게 된다.
  // 높이는 CSS 변수로만 잡고, 여기서 clientHeight를 다시 쓰지 않는다.
  // 예전에 높이·스크롤바를 건드릴 때마다 ResizeObserver가 다시 돌아 깜빡였다.
  let chosenWidth = "768";
  let appliedKey = "";
  function applyPreviewWidth() {
    const wanted = Number(chosenWidth);
    const room = previewScroll.clientWidth;
    if (room <= 0) return;
    const scale = Math.min(1, room / wanted);
    const key = `${wanted}:${room}`;
    if (key === appliedKey) return;
    appliedKey = key;
    if (frame.getAttribute("width") !== String(wanted)) frame.width = String(wanted);
    previewScroll.style.setProperty("--preview-width", `${wanted}px`);
    previewScroll.style.setProperty("--preview-scale", String(scale));
    previewScroll.style.setProperty("--preview-fit-width", `${wanted * scale}px`);
  }
  function setPreviewWidth(width) {
    if (!["390", "768", "1280"].includes(width)) return;
    chosenWidth = width;
    appliedKey = "";
    for (const button of widthButtons)
      button.setAttribute("aria-pressed", String(button.dataset.previewWidth === width));
    applyPreviewWidth();
    try { localStorage.setItem(WIDTH_STORE, width); } catch { /* storage unavailable */ }
  }
  for (const button of widthButtons)
    button.addEventListener("click", () => setPreviewWidth(button.dataset.previewWidth));
  new ResizeObserver(applyPreviewWidth).observe(previewScroll);
  try {
    setPreviewWidth(localStorage.getItem(WIDTH_STORE) || "768");
  } catch {
    setPreviewWidth("768");
  }

  function remember() {
    try {
      localStorage.setItem(
        `${STORE}:${autosaveId}`,
        JSON.stringify({ slug: slug.value, source: text.value, pending }),
      );
    } catch {
      /* storage unavailable */
    }
  }

  function recall() {
    try {
      const current = localStorage.getItem(`${STORE}:${autosaveId}`);
      if (current) return JSON.parse(current);
      // Earlier versions kept one browser-wide copy. Move it to this tab.
      const legacy = localStorage.getItem(STORE);
      if (legacy) localStorage.removeItem(STORE);
      return JSON.parse(legacy || "null");
    } catch {
      return null;
    }
  }

  // 상태줄 한 줄. lint는 오류를 먼저 세운다 — 경고 스무 건 아래에 묻힌
  // 오류는 없는 것과 같다.
  function say(message, findings) {
    status.textContent = "";
    status.dataset.level = "";
    const line = document.createElement("span");
    line.textContent = message;
    status.append(line);
    if (!findings || !findings.length) return;
    const errors = findings.filter((item) => item.level === "error");
    status.dataset.level = errors.length ? "error" : "warn";
    const list = document.createElement("ul");
    for (const item of [...errors, ...findings.filter((i) => i.level !== "error")]) {
      const row = document.createElement("li");
      row.dataset.level = item.level;
      row.textContent = item.message;
      list.append(row);
    }
    status.append(list);
  }

  // 커서 자리에 조각을 꽂는다.
  //
  // block인 조각은 제 줄에서 시작하고 제 줄에서 끝나야 한다 — 문단 한가운데
  // 꽂힌 표는 표가 아니라 파이프가 섞인 글자다. 그래서 앞뒤로 빈 줄이
  // 있는지 보고, 없으면 만든다. 이미 있으면 더 만들지 않는다.
  function insert(snippet, block) {
    const start = text.selectionStart;
    const end = text.selectionEnd;
    const before = text.value.slice(0, start);
    const after = text.value.slice(end);

    let head = "";
    let tail = "";
    if (block) {
      if (before && !/\n\n$/.test(before)) head = /\n$/.test(before) ? "\n" : "\n\n";
      if (after && !/^\n\n/.test(after)) tail = /^\n/.test(after) ? "\n" : "\n\n";
    }

    const at = snippet.indexOf(CARET);
    const body = snippet.split(CARET).join("");
    text.value = before + head + body + tail + after;
    const caret = start + head.length + (at === -1 ? body.length : at);
    text.focus();
    text.setSelectionRange(caret, caret);
    changed();
  }

  for (const button of rail.querySelectorAll("button[data-at]"))
    button.addEventListener("click", () => {
      const [group, item] = button.dataset.at.split(".").map(Number);
      const chosen = groups[group]?.items[item];
      if (chosen) insert(chosen.snippet, chosen.block);
    });

  // 현대 한글은 IME가 조합한다. 옛 자모 버튼을 누를 때만 커서 음절을
  // 조합 자모로 바꾼다. 조합 중 버튼을 눌러도 IME의 미완성 글자를 훼손하지 않는다.
  let composing = false;
  text.addEventListener("compositionstart", () => { composing = true; });
  text.addEventListener("compositionend", () => { composing = false; });
  for (const [attribute, keys] of [
    ["data-old", OLD_HANGUL_KEYS],
    ["data-final", OLD_HANGUL_FINALS],
  ])
    for (const button of rail.querySelectorAll(`button[${attribute}]`))
      button.addEventListener("click", () => {
        if (composing) return;
        const key = keys[Number(button.getAttribute(attribute))];
        if (!key) return;
        const result = insertOldHangul(text.value, text.selectionStart, text.selectionEnd, key);
        text.value = result.value;
        text.focus();
        text.setSelectionRange(result.caret, result.caret);
        changed();
      });

  // 늦게 온 응답이 최신 응답을 덮지 않게 한다. 빠르게 치면 요청 셋이 동시에
  // 날아 있고, 돌아오는 순서는 보낸 순서가 아니다.
  let sent = 0;
  let shown = 0;
  let timer = 0;

  async function draw() {
    const mine = ++sent;
    let answer;
    try {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: text.value }),
      });
      answer = await response.json();
    } catch (error) {
      // 서버가 다시 뜨는 중이다 — 저장하면 nodemon이 빌드를 돌리고 그 사이
      // 서버가 잠깐 없다. 그린 것을 그대로 두고 말만 한다.
      if (mine > shown) say(`서버에 닿지 못했다 — ${error.message}`);
      return;
    }
    if (mine <= shown) return;
    shown = mine;
    if (!answer.ok) {
      // 원고는 늘 반쪽인 순간을 지난다. 마지막으로 성공한 화면을 지운 채
      // 오류만 세워 두면 쓰는 사람이 자리를 잃는다.
      say(`렌더 실패 — ${answer.message}`);
      return;
    }
    previewHtml = answer.content;
    showPreview();
    if (!slug.value && answer.slug && answer.slug !== "preview")
      slug.value = answer.slug;
    const count = answer.lint.length;
    say(count ? `lint ${count}건` : "이상 없음", answer.lint);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(draw, 250);
  }

  let autosaveTimer = 0;
  let autosaveWork = null;
  let editVersion = 0;

  function queueAutosave(delay = 1500) {
    clearTimeout(autosaveTimer);
    autosaveStatus.textContent = "서버 임시저장 대기 중";
    autosaveTimer = setTimeout(() => { void flushAutosave(); }, delay);
  }

  function changed() {
    pending = true;
    editVersion++;
    remember();
    schedule();
    queueAutosave();
  }

  async function flushAutosave() {
    clearTimeout(autosaveTimer);
    if (!pending) return true;
    if (autosaveWork) {
      await autosaveWork;
      if (!pending) return true;
      if (autosaveWork) return false;
    }
    autosaveWork = (async () => {
      while (pending) {
        const version = editVersion;
        const id = autosaveId;
        try {
          autosaveStatus.textContent = "서버에 임시저장 중…";
          const response = await fetch("/api/autosave", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, slug: slug.value, source: text.value }),
          });
          const answer = await response.json();
          if (!answer.ok) throw new Error(answer.message || `HTTP ${response.status}`);
          if (version === editVersion && id === autosaveId) {
            pending = false;
            remember();
            autosaveStatus.textContent = "서버에 임시저장됨";
            void refreshList();
          }
        } catch (error) {
          queueAutosave(5000);
          autosaveStatus.textContent = `임시저장 실패 — ${error.message} (재시도 예정)`;
          return false;
        }
      }
      return true;
    })();
    try { return await autosaveWork; }
    finally { autosaveWork = null; }
  }

  async function refreshList() {
    try {
      const response = await fetch("/api/manuscripts");
      const answer = await response.json();
      if (!answer.ok) throw new Error(answer.message || `HTTP ${response.status}`);
      const selected = drafts.value;
      drafts.replaceChildren(new Option("원고를 선택하세요", ""));
      for (const [label, prefix, entries] of [
        ["임시저장", "auto", answer.autosaves],
        ["초안", "draft", answer.drafts],
        ["게시 글", "post", answer.posts.filter((post) =>
          !answer.drafts.some((draft) => draft.slug === post.slug))],
      ]) {
        if (!entries.length) continue;
        const group = document.createElement("optgroup");
        group.label = label;
        for (const entry of entries) {
          const key = prefix === "auto" ? entry.id : entry.slug;
          const option = new Option(`${entry.title} (${entry.slug || "이름 없음"})`, `${prefix}:${key}`);
          group.append(option);
        }
        drafts.append(group);
      }
      drafts.value = selected;
      if (drafts.selectedIndex < 0) drafts.value = "";
      return true;
    } catch {
      return false;
    }
  }

  text.addEventListener("input", changed);
  slug.addEventListener("input", changed);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && pending) void flushAutosave();
  });
  refresh.addEventListener("click", async () => {
    if (!await refreshList()) say("원고 목록을 불러오지 못했다");
  });

  // Tab이 다음 칸으로 가 버리면 코드 펜스 안을 들여쓸 수 없다. 이 칸
  // 안에서만 두 칸을 넣는다.
  text.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    insert("  ", false);
  });

  save.addEventListener("click", async () => {
    const name = slug.value.trim();
    if (!name) {
      say("이름(slug)을 먼저 적는다");
      slug.focus();
      return;
    }
    try {
      if (!await flushAutosave()) {
        say("임시저장에 실패했다. 다시 시도한 뒤 저장한다");
        return;
      }
      const savingVersion = editVersion;
      const response = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: name, source: text.value, autosaveId }),
      });
      const answer = await response.json();
      if (!answer.ok) {
        say(`저장 실패 — ${answer.message}`);
        return;
      }
      slug.value = answer.slug;
      try { localStorage.removeItem(`${STORE}:${autosaveId}`); } catch { /* storage unavailable */ }
      useId(newId());
      pending = editVersion !== savingVersion;
      remember();
      if (pending) queueAutosave();
      else autosaveStatus.textContent = "초안으로 저장됨";
      setTimeout(() => { void refreshList(); }, 1500);
      status.textContent = "";
      const line = document.createElement("span");
      line.textContent = `${answer.path} 저장됨 — 다시 굽고 나면 `;
      const link = document.createElement("a");
      link.href = `/${encodeURIComponent(answer.slug)}/`;
      link.textContent = `/${answer.slug}/`;
      status.dataset.level = "";
      status.append(line, link);
    } catch (error) {
      say(`저장 실패 — ${error.message}`);
    }
  });

  async function loadManuscript(selection) {
    if (!selection) {
      say("목록에서 원고를 선택한다");
      drafts.focus();
      return false;
    }
    if (
      text.value.trim() &&
      text.value !== starter &&
      !confirm("현재 원고를 임시저장하고 다른 원고를 불러온다")
    )
      return false;
    if (!await flushAutosave()) {
      say("현재 원고의 임시저장에 실패해 불러오기를 멈췄다");
      return false;
    }
    try {
      const loadingVersion = editVersion;
      const [kind, wanted] = selection.split(":", 2);
      if (!["auto", "draft", "post"].includes(kind) || !wanted) throw new Error("원고 선택이 올바르지 않다");
      const response = await fetch(
        kind === "auto" ? `/api/autosave?id=${encodeURIComponent(wanted)}` :
          `/api/draft?slug=${encodeURIComponent(wanted)}`,
      );
      const answer = await response.json();
      if (!answer.ok) {
        say(`불러오기 실패 — ${answer.message}`);
        return false;
      }
      if (editVersion !== loadingVersion) {
        say("불러오는 동안 현재 원고가 바뀌어 불러오기를 멈췄다");
        return false;
      }
      text.value = answer.source;
      slug.value = answer.slug;
      useId(kind === "auto" ? answer.id : newId());
      pending = false;
      remember();
      schedule();
      autosaveStatus.textContent = kind === "auto" ? "서버 임시저장을 불러옴" : "원고를 불러옴";
      say(kind === "auto" ? "임시저장을 불러옴" : `${answer.path} 불러옴`);
      return true;
    } catch (error) {
      say(`불러오기 실패 — ${error.message}`);
      return false;
    }
  }

  load.addEventListener("click", () => {
    void loadManuscript(drafts.value);
  });

  fresh.addEventListener("click", async () => {
    if (text.value.trim() && !confirm("현재 원고를 임시저장하고 새로 시작한다")) return;
    if (!await flushAutosave()) {
      say("현재 원고의 임시저장에 실패해 새 원고를 열지 않았다");
      return;
    }
    useId(newId());
    text.value = starter || "";
    slug.value = "";
    drafts.value = "";
    pending = false;
    text.focus();
    schedule();
    remember();
    autosaveStatus.textContent = "새 원고";
  });

  const wanted = new URLSearchParams(location.search).get("slug");
  const saved = recall();
  text.value = saved?.source ?? starter ?? "";
  slug.value = saved?.slug ?? "";
  pending = Boolean(saved?.pending);
  if (pending) queueAutosave();
  void refreshList();
  if (wanted) {
    // 주소로 다른 원고를 열더라도 브라우저에 남은 미저장 글을 묻지 않고
    // 덮어쓰지는 않는다. 불러오기에 실패하면 그 글을 계속 보여 준다.
    loadManuscript(`draft:${wanted}`).then((ok) => {
      if (!ok) draw();
    });
  } else {
    draw();
    if (!saved) {
      const restoringId = autosaveId;
      fetch(`/api/autosave?id=${encodeURIComponent(autosaveId)}`)
        .then((response) => response.json()).then((answer) => {
          if (!answer.ok || pending || restoringId !== autosaveId || editVersion) return;
          text.value = answer.source;
          slug.value = answer.slug;
          remember();
          schedule();
          autosaveStatus.textContent = "서버 임시저장을 복원함";
        }).catch(() => {});
    }
  }
})();
