// 화면 그리기와 버튼 동작
(function () {
  "use strict";
  const $ = (q, el) => (el || document).querySelector(q);
  const app = $("#app");
  let storage = null;
  try { storage = window.localStorage; } catch (e) { /* 저장을 막아 둔 브라우저 */ }
  const E = new Engine(PROBLEMS, storage);
  const touch = window.matchMedia("(pointer: coarse)").matches;
  let screen = "home";
  let message = null; // 문제 화면의 안내 {kind, html}
  let systemKeys = !touch; // 터치 기기에서는 화면 버튼판을 먼저 쓴다
  let lastAct = Date.now();

  const web = location.protocol.startsWith("http");
  const ios = /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  let installEvent = null;

  const minutes = (sec) => Math.floor(sec / 60);
  const level = (n) => LEVELS[n - 1];
  const totalNew = PROBLEMS.length;

  // ---------- 공통 ----------
  let toastTimer;
  function toast(text) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 3500);
  }
  function confirmBox(title, body, okText, onOk, danger) {
    const d = $("#dialog");
    d.innerHTML = `<h2>${title}</h2><p style="margin-top:8px">${body}</p><div class="row"><button class="btn" data-x>취소</button><button class="btn ${danger ? "danger" : "main"}" data-ok>${okText}</button></div>`;
    $("[data-x]", d).onclick = () => d.close();
    $("[data-ok]", d).onclick = () => { d.close(); onOk(); };
    d.showModal();
  }
  function go(name) { screen = name; message = null; render(); window.scrollTo(0, 0); }
  function nav() {
    const items = [["home", "홈"], ["ideas", "아이디어"], ["record", "기록"], ["settings", "설정"]];
    return `<header class="top"><nav aria-label="메뉴">${items.map(([k, t]) => `<button data-go="${k}"${screen === k ? ' aria-current="page"' : ""}>${t}</button>`).join("")}</nav></header>`;
  }
  const saveWarning = () => (E.saveError ? `<p class="note bad">이 브라우저에는 기록을 저장할 수 없어요. 창을 닫으면 기록이 사라집니다.</p>` : "");

  // ---------- 홈 화면에 추가 ----------
  function installCard() {
    if (!web || installed) return "";
    if (ios) return `<section class="card"><h2>먼저 홈 화면에 추가하세요</h2>
      <p>사파리의 공유 버튼(네모에서 화살표가 위로 나가는 모양)을 누르고 <b>홈 화면에 추가</b>를 고른 뒤, 홈 화면에 생긴 ‘적분 연습’으로 여세요.</p>
      <p class="small muted">이대로 사파리에서 쓰면 7일 동안 쉬었을 때 학습 기록이 지워질 수 있습니다. 홈 화면에서 연 앱의 기록은 사파리와 따로 저장되므로, 문제를 풀기 전에 추가하는 것이 좋습니다.</p></section>`;
    return installEvent ? `<section class="card"><div class="row between"><p>홈 화면에 추가하면 앱처럼 열 수 있어요.</p><button class="btn" data-install>홈 화면에 추가</button></div></section>` : "";
  }

  // ---------- 홈 ----------
  function home() {
    const s = E.s;
    const sec = E.today().sec;
    const goal = s.goal * 60;
    const fresh = s.cur && !s.cur.done ? E.byId[s.cur.id] : E.nextNew();
    const left = Object.keys(s.wrong).length;
    const seen = Object.keys(s.seen).length;
    const skipped = E.skipped();
    const at = fresh ? levelOf(fresh.id) : 0;
    const finished = !fresh && !left;
    const cells = E.cells();
    const map = LEVELS.map((L) => {
      const C = cells[L.n] || [];
      const n = C.reduce((a, c) => a + c.ids.length, 0);
      const k = C.reduce((a, c) => a + c.seen, 0);
      const cls = k === n ? "done" : at === L.n ? "now" : "";
      return `<li class="${cls}"><span class="node">${L.n}</span><div class="body"><div class="row between"><b>${L.name}</b><span class="small muted num">${k} / ${n}</span></div>
        <div class="cells" aria-hidden="true">${C.map((c) => `<span class="cell">${c.ids.map((id) => `<i class="${s.wrong[id] ? "fix" : s.seen[id] ? "on" : ""}"></i>`).join("")}</span>`).join("")}</div></div></li>`;
    }).join("");
    const first = s.served === 0 && !s.cur;
    return `${nav()}<main class="wrap stack">${saveWarning()}${installCard()}
      <section class="card">
        <div class="row between"><h1>${first ? "적분 연습을 시작해요" : finished ? (skipped.length ? `${s.from}단계부터 끝까지 풀었어요` : "모든 문제를 풀었어요") : fresh ? `${at}단계 · ${level(at).name}` : "틀렸던 문제 마무리"}</h1></div>
        <div class="facts">
          <div><span class="small muted">오늘</span><b class="num">${minutes(sec)}<span class="small muted"> / ${s.goal}분</span></b></div>
          <div><span class="small muted">연속 학습</span><b class="num">${E.streak()}일</b></div>
          <div><span class="small muted">XP</span><b class="num">${s.xp.toLocaleString()}</b></div>
        </div>
        <div class="bar" role="progressbar" aria-label="오늘 목표" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(sec / goal * 100))}"><i style="width:${Math.min(100, sec / goal * 100)}%"></i></div>
        ${finished ? (skipped.length ? "" : `<p>지금 들어 있는 ${totalNew}문제를 모두 마쳤습니다.</p>`) : `<button class="btn main wide" data-go="play">${first ? "첫 문제 풀기" : "이어서 풀기"}</button>`}
        ${first ? `<p class="small muted">1단계가 너무 쉬우면 <button class="btn" data-go="settings">시작 단계 고르기</button></p>` : ""}
      </section>
      <section class="card"><div class="row between"><h2>지도</h2><span class="small muted num">${seen} / ${totalNew}문제${left ? ` · 다시 풀 문제 ${left}개` : ""}</span></div>${skipped.length ? `<div class="row between"><span class="small muted">지나온 단계에 아직 풀지 않은 문제가 ${skipped.length}개 있어요.</span><button class="btn" data-back="${levelOf(skipped[0].id)}">${levelOf(skipped[0].id)}단계부터 풀기</button></div>` : ""}<ol class="map">${map}</ol></section>
    </main>`;
  }

  // ---------- 문제 ----------
  const KEYS = [
    ["7"], ["8"], ["9"], ["÷", "/"], ["(", "("], [")", ")"], ["$sqrt(x)$", "sqrt()", 1, "루트"], ["ln", "ln()", 1],
    ["4"], ["5"], ["6"], ["×", "*"], ["$x$", "x", 0, "x"], ["▢²", "^2", 0, "제곱"], ["$cbrt(x)$", "cbrt()", 1, "세제곱근"], ["$e^x$", "e^()", 1, "e의 거듭제곱"],
    ["1"], ["2"], ["3"], ["−", "-"], ["$pi$", "pi", 0, "파이"], ["▢ⁿ", "^()", 1, "거듭제곱"], ["|x|", "||", 1, "절댓값"], ["arctan", "arctan()", 1],
    ["0"], ["."], ["e"], ["+"], ["sin", "sin()", 1], ["cos", "cos()", 1], ["tan", "tan()", 1], ["arcsin", "arcsin()", 1],
    ["←", "left", 0, "왼쪽으로"], ["→", "right", 0, "오른쪽으로"], ["⌫", "back", 0, "한 글자 지우기"], ["모두 지움", "clear"],
  ];
  function pad() {
    return `<div class="pad" aria-label="수식 버튼판">${KEYS.map(([t, , , label], i) => `<button type="button" data-key="${i}" class="${i % 8 > 3 && i < 32 ? "f" : ""}"${label ? ` aria-label="${label}"` : ""}>${t.startsWith("$") ? M.rich(t) : t}</button>`).join("")}</div>`;
  }
  function press(i) {
    const box = $("#answer");
    const [t, ins, back] = KEYS[i];
    let a = box.selectionStart, b = box.selectionEnd;
    if (ins === "left" || ins === "right") { const p = ins === "left" ? Math.max(0, a - 1) : Math.min(box.value.length, b + 1); box.setSelectionRange(p, p); } else if (ins === "clear") { box.value = ""; } else if (ins === "back") {
      if (a === b) a = Math.max(0, a - 1);
      box.setRangeText("", a, b, "end");
    } else {
      box.setRangeText(ins || t, a, b, "end");
      if (back) { const p = box.selectionStart - back; box.setSelectionRange(p, p); }
    }
    box.focus();
    typed();
  }
  function typed() {
    const box = $("#answer");
    E.s.cur.text = box.value;
    E.save();
    const out = $("#preview");
    if (!box.value.trim()) { out.innerHTML = `<span class="muted">입력한 식이 여기에 수식으로 보여요</span>`; return; }
    try { out.innerHTML = M.mathml(M.parse(box.value), true); } catch (e) {
      if (!(e instanceof M.MathError)) throw e;
      out.innerHTML = `<span class="muted">${e.message.replace(/</g, "&lt;")}</span>`;
    }
  }

  function play() {
    const cur = E.current();
    if (!cur) { screen = "home"; return home(); }
    const p = E.problem(cur);
    const base = E.byId[cur.id];
    const lv = levelOf(cur.id);
    const cell = E.cells()[lv].find((c) => c.ids.includes(cur.id));
    const frac = cell.seen / cell.ids.length * 100;
    const definite = p.hi !== undefined;
    const title = p.type === "choice" ? M.rich(p.q) : definite ? "정적분의 값을 구하세요" : "다음을 적분하세요";
    return `<main class="wrap stack">
      <div class="play-top"><button class="icon" data-go="home" aria-label="홈으로">✕</button><div class="bar" role="progressbar" aria-label="이 칸의 진행" aria-valuemin="0" aria-valuemax="${cell.ids.length}" aria-valuenow="${cell.seen}"><i style="width:${frac}%"></i></div><span class="small muted num" id="clock">오늘 ${minutes(E.today().sec)}분</span></div>
      ${saveWarning()}
      <section class="card">
        <div class="row between small muted"><span>${lv}단계 · ${level(lv).name}</span></div>
        <h1>${title}</h1>
        <div class="formula">${M.mathml(M.integralOf(p), true)}</div>
        ${p.type === "choice" ? choices(p, cur) : cur.done ? "" : entry(cur, definite)}
        ${hints(p, cur)}
        ${cur.done ? "" : actions(p, cur)}
      </section>
      ${cur.done ? solved(p, base, cur) : ""}
    </main>`;
  }
  function entry(cur, definite) {
    const val = cur.text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    return `<form id="form" class="stack" style="gap:10px"><label for="answer" class="small muted">답${definite ? "" : " (C는 쓰지 않아도 돼요)"}</label>
      <input id="answer" class="answer" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="예: ${definite ? "pi/4 + ln(2)" : "x^2/2 + ln(x)"}" value="${val}"${systemKeys ? "" : ' inputmode="none"'}>
      <div id="preview" class="preview"></div>
      <div id="msg" aria-live="polite">${message ? `<p class="note ${message.kind}">${message.html}</p>` : ""}</div>
      ${pad()}
      ${touch ? `<button type="button" class="btn" data-keys>${systemKeys ? "기기 자판 끄기" : "기기 자판으로 쓰기"}</button>` : ""}</form>`;
  }
  function choices(p, cur) {
    return `<div class="options">${cur.order.map((i, k) => {
      const o = p.opt[i];
      const picked = cur.picks.includes(i);
      const open = cur.done || picked;
      const cls = open ? (o.ok ? "yes" : picked ? "no" : "") : "";
      return `<button type="button" class="option ${cls}" data-pick="${i}"${cur.done || picked ? " disabled" : ""}><span class="tag">${k + 1}</span><span>${M.rich(o.t)}${open ? `<span class="why">${o.ok ? "<b>맞아요.</b> " : ""}${M.rich(o.why)}</span>` : ""}</span></button>`;
    }).join("")}</div>`;
  }
  function hints(p, cur) {
    const out = [];
    if (cur.hints > 0) out.push(`<p class="note"><b>힌트 1</b> ${M.rich(IDEAS[p.idea].q)}</p>`);
    if (cur.hints > 1 && p.h) out.push(`<p class="note"><b>힌트 2</b> ${M.rich(p.h)}</p>`);
    return out.join("");
  }
  function actions(p, cur) {
    const max = p.type === "choice" ? 1 : 2;
    return `<div class="row">${cur.hints < max ? `<button class="btn" data-hint>힌트 ${max > 1 ? cur.hints + 1 : ""}</button>` : ""}<button class="btn" data-solution>풀이 보기</button>${p.type === "input" ? `<button class="btn main" data-check style="margin-left:auto;min-width:120px">확인</button>` : ""}</div>`;
  }
  function solved(p, base, cur) {
    const head = cur.right ? `<p class="note good"><b>맞았어요!</b> +${cur.gain} XP</p>` : `<p class="note"><b>풀이를 보고 넘어가요.</b> 조금 뒤에 다시 나옵니다. +${cur.gain} XP</p>`;
    const extra = [];
    if (cur.review) extra.push(cur.cleared ? "전에 틀렸던 문제예요. 두 번 연속으로 맞혀서 이제 나오지 않아요." : "전에 틀렸던 문제예요.");
    else if (cur.right && cur.wrong) extra.push("처음에 틀려서, 조금 뒤에 한 번 더 나와요.");
    if (cur.newIdea) extra.push(`새 아이디어를 모았어요: ${IDEAS[p.idea].name}`);
    return `<section class="card" id="solved">${head}${extra.map((t) => `<p>${t}</p>`).join("")}
      <h2>답</h2><div class="ans">${M.mathml(p.ans, true)}</div>
      <h2>풀이</h2>${p.h ? `<p><b>실마리</b> ${M.rich(p.h)}</p>` : ""}<ol class="steps">${p.steps.map((t) => `<li>${M.rich(t)}</li>`).join("")}</ol>
      <p class="note"><b>핵심 아이디어</b> ${IDEAS[p.idea].name}</p>
      ${p.alt ? `<p><b>다른 방법</b> ${M.rich(p.alt)}</p>` : ""}
      <button class="btn main wide" data-next>다음 문제</button></section>`;
  }
  function check() {
    const cur = E.s.cur;
    const g = M.grade(E.problem(cur), $("#answer").value);
    if (g.r === "ok") { message = null; E.right(); finish(); return; }
    if (g.r === "wrong") { E.miss(); message = { kind: "bad", html: "<b>아직 아니에요.</b> 다시 생각해 보세요. 막히면 힌트를 볼 수 있어요." }; } else message = { kind: "", html: g.msg.replace(/</g, "&lt;") };
    $("#msg").innerHTML = `<p class="note ${message.kind}">${message.html}</p>`;
  }
  function finish() {
    render();
    const box = $("#solved");
    if (box) { box.scrollIntoView({ block: "start", behavior: "smooth" }); $("[data-next]").focus({ preventScroll: true }); }
  }

  // ---------- 아이디어 ----------
  function ideas() {
    const got = E.s.ideas;
    return `${nav()}<main class="wrap stack"><div><h1>아이디어 모음</h1><p class="muted">${Object.keys(IDEAS).length}가지 중 ${Object.keys(got).length}가지를 모았어요.</p></div>
      <div class="ideas">${Object.entries(IDEAS).map(([k, I]) => got[k]
        ? `<section class="card"><h2>${I.name}</h2><p>${I.q}</p><div class="big">${M.mathml(M.integralOf(E.byId[got[k]]), true)}</div></section>`
        : `<section class="card locked"><h2 class="muted">${I.name}</h2><p class="small muted">${I.lv}에서 만나요.</p></section>`).join("")}</div></main>`;
  }

  // ---------- 기록 ----------
  function record() {
    const s = E.s;
    const days = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push([d, (s.days[dayKey(d)] || { sec: 0 }).sec]); }
    const top = Math.max(s.goal * 60, ...days.map((d) => d[1]));
    const total = Object.values(s.days).reduce((a, d) => a + d.sec, 0);
    const st = E.levelStats();
    const rows = LEVELS.filter((L) => st[L.n]).map((L) => {
      const o = st[L.n];
      return `<tr><td>${L.n}단계 ${L.name}</td><td class="num">${o.n}</td><td class="num">${Math.round(o.ok / o.n * 100)}%</td><td class="num">${o.inputN ? (o.inputSec / o.inputN / 60).toFixed(1) + "분" : "–"}</td><td class="num">${L.min}분</td></tr>`;
    }).join("");
    const wrong = Object.entries(s.wrong).sort((a, b) => a[1].due - b[1].due);
    return `${nav()}<main class="wrap stack"><h1>기록</h1>
      <section class="card"><div class="row between"><h2>날짜별 학습 시간(분)</h2><span class="small muted num">모두 ${Math.floor(total / 3600)}시간 ${minutes(total % 3600)}분 · ${s.served}문제</span></div>
        <div class="days">${days.map(([d, sec]) => `<div><span class="num">${sec >= 60 ? minutes(sec) : ""}</span><span class="col"><i style="height:${sec / top * 100}%"></i></span><span class="num">${d.getMonth() + 1}/${d.getDate()}</span></div>`).join("")}</div></section>
      <section class="card"><h2>단계별 결과</h2>${rows ? `<div class="scroll"><table><thead><tr><th>단계</th><th>새 문제</th><th>첫 답 정답률</th><th>직접 입력 평균</th><th>설명서 예상</th></tr></thead><tbody>${rows}</tbody></table></div><p class="small muted">평균 시간이 예상과 많이 다르면 8주에 맞게 문제 수를 조정할 수 있어요.</p>` : `<p class="muted">문제를 풀면 단계별 정답률과 걸린 시간이 여기에 쌓여요.</p>`}</section>
      <section class="card"><h2>틀린 문제 ${wrong.length}개</h2>${wrong.length ? `<ul class="list">${wrong.map(([id, w]) => { const p = E.byId[id]; const left = w.due - s.served; return `<li><span class="small muted num">${levelOf(id)}단계 · ${left > 0 ? `약 ${left}문제 뒤에 다시 나와요` : "곧 다시 나와요"}</span><div class="big">${M.mathml(M.integralOf(p), true)}</div></li>`; }).join("")}</ul>` : `<p class="muted">지금은 다시 풀 문제가 없어요.</p>`}</section></main>`;
  }

  // ---------- 설정 ----------
  function settings() {
    const s = E.s;
    return `${nav()}<main class="wrap stack"><h1>설정</h1>${saveWarning()}
      <section class="card"><label class="field"><h2>하루 목표 시간</h2><select id="goal">${[...new Set([20, 40, 60, 90, 120, s.goal])].sort((a, b) => a - b).map((m) => `<option value="${m}"${m === s.goal ? " selected" : ""}>${m}분</option>`).join("")}</select></label></section>
      <section class="card"><label class="field"><h2>시작 단계</h2><p class="small muted">고른 단계부터 아직 풀지 않은 문제가 순서대로 나옵니다.</p><select id="from">${LEVELS.map((L) => `<option value="${L.n}"${L.n === s.from ? " selected" : ""}>${L.n}단계 ${L.name}</option>`).join("")}</select></label></section>
      <section class="card"><h2>기록 백업</h2><p class="small muted">기록은 이 브라우저에만 저장됩니다. 브라우저 기록을 지우면 함께 사라지니 가끔 파일로 보관하세요.</p>
        <div class="row"><button class="btn" data-export>백업 파일 만들기</button><button class="btn" data-import>백업 파일 불러오기</button><input id="file" type="file" accept=".json,application/json" hidden></div></section>
      <section class="card"><h2>처음부터 다시</h2><div class="row"><button class="btn danger" data-reset>모든 기록 지우기</button></div></section></main>`;
  }
  async function download() {
    const name = `적분앱-백업-${dayKey(new Date())}.json`;
    const file = new File([E.exportText()], name, { type: "application/json" });
    // 패드의 홈 화면 앱에서는 내려받기가 막힐 수 있어 공유 창으로 저장한다
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  async function restore(file) {
    const text = await file.text();
    confirmBox("기록을 바꿀까요?", "지금 기록이 백업 파일의 기록으로 바뀝니다.", "불러오기", () => {
      try { E.importText(text); toast("백업한 기록을 불러왔어요."); go("home"); } catch (e) { toast("이 앱의 백업 파일이 아니에요."); }
    });
  }

  // ---------- 그리기와 이벤트 ----------
  function render() {
    app.innerHTML = { home, play, ideas, record, settings }[screen]();
    if (screen === "play" && $("#answer")) { typed(); if (!touch) $("#answer").focus({ preventScroll: true }); }
  }
  app.addEventListener("pointerdown", (e) => { if (e.target.closest("[data-key]")) e.preventDefault(); });
  app.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.go) go(d.go);
    else if (d.key) press(+d.key);
    else if ("check" in d) check();
    else if ("hint" in d) { E.hint(); render(); }
    else if ("solution" in d) { message = null; E.solution(); finish(); }
    else if ("next" in d) { message = null; if (E.advance()) go("play"); else go("home"); }
    else if (d.pick) {
      const cur = E.s.cur, i = +d.pick;
      cur.picks.push(i);
      if (E.byId[cur.id].opt[i].ok) { message = null; E.right(); finish(); } else { E.miss(); render(); }
    } else if ("keys" in d) { systemKeys = !systemKeys; render(); $("#answer").focus(); }
    else if (d.back) { E.moveTo(+d.back); go("play"); }
    else if ("install" in d) { installEvent.prompt(); installEvent = null; render(); }
    else if ("export" in d) download();
    else if ("import" in d) $("#file").click();
    else if ("reset" in d) confirmBox("모든 기록을 지울까요?", "푼 문제, 학습 시간, XP가 모두 사라지고 되돌릴 수 없습니다.", "모두 지우기", () => { E.reset(); toast("기록을 지웠어요."); go("home"); }, true);
  });
  app.addEventListener("submit", (e) => { e.preventDefault(); check(); });
  app.addEventListener("input", (e) => { if (e.target.id === "answer") typed(); });
  app.addEventListener("change", (e) => {
    if (e.target.id === "goal") { E.s.goal = +e.target.value; E.save(); toast("하루 목표를 바꿨어요."); }
    if (e.target.id === "from") { E.moveTo(+e.target.value); toast(`${E.s.from}단계부터 나와요.`); }
    if (e.target.id === "file" && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ""; }
  });
  document.addEventListener("keydown", (e) => {
    if (screen !== "play" || e.ctrlKey || e.metaKey || e.altKey || $("#dialog").open) return;
    if (/^[1-4]$/.test(e.key)) { const o = document.querySelectorAll("[data-pick]")[+e.key - 1]; if (o && !o.disabled) o.click(); }
  });

  // ---------- 시간 재기 ----------
  // 문제 화면을 보고 있을 때만 센다. 종이에 오래 풀 수 있으므로 15분까지는 손대지 않아도 이어서 센다.
  ["pointerdown", "keydown", "scroll"].forEach((n) => document.addEventListener(n, () => { lastAct = Date.now(); }, { passive: true, capture: true }));
  let last = Date.now();
  let unsaved = 0;
  setInterval(() => {
    const now = Date.now();
    const gap = Math.min(5, (now - last) / 1000);
    last = now;
    if (screen !== "play" || document.hidden || now - lastAct > 15 * 60 * 1000) return;
    if (E.tick(gap)) toast(`오늘 목표 ${E.s.goal}분을 채웠어요. 더 풀어도 좋아요.`);
    unsaved += gap;
    const c = $("#clock");
    if (c) c.textContent = `오늘 ${minutes(E.today().sec)}분`;
    if (unsaved >= 10) { unsaved = 0; E.save(); }
  }, 1000);
  document.addEventListener("visibilitychange", () => { last = Date.now(); if (document.hidden) E.save(); else lastAct = Date.now(); });
  window.addEventListener("pagehide", () => E.save());

  // ---------- 인터넷 주소로 열었을 때만: 오프라인 사용과 설치 ----------
  if (web) {
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = "manifest.webmanifest";
    document.head.append(link);
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; if (screen === "home") render(); });
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { /* 인터넷이 있을 때는 그대로 쓸 수 있다 */ });
    if (installed && navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }

  render();
})();
