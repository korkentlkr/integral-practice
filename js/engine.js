// 진행 순서, 틀린 문제 섞기, 기록 저장
(function (root) {
  "use strict";
  const KEY = "jeokbun-v1";
  const FIRST_GAP = 10; // 틀린 뒤 다시 나오기까지의 문제 수
  const SECOND_GAP = 30; // 다시 맞힌 뒤 한 번 더 나오기까지의 문제 수
  const NEW_PER_REVIEW = 4; // 복습 1문제 사이에 들어가는 새 문제의 최소 개수(5문제 중 최대 1문제)
  const STREAK_SEC = 20 * 60;
  // 문제는 세 번에 나누어 만들었고, 묶음마다 번호가 커질수록 어렵다. 단계마다 첫째, 둘째 묶음이 끝나는 번호
  const PARTS = { 1: [10, 20], 2: [10, 25], 3: [10, 30], 4: [20, 60], 5: [10, 35], 6: [10, 35], 7: [10, 40], 8: [10, 40], 9: [10, 35], 10: [10, 30] };

  const levelOf = (id) => +id.split("-")[0];
  // 한 단계 안에서 세 묶음을 섞어 쉬운 것부터 어려운 것까지 한 줄로 놓는다
  const inOrder = (problems) => {
    const num = (p) => +p.id.split("-")[1];
    const size = {};
    for (const p of problems) size[levelOf(p.id)] = Math.max(size[levelOf(p.id)] || 0, num(p));
    const at = (p) => {
      const lv = levelOf(p.id), [a, b] = PARTS[lv], n = num(p);
      const [lo, hi] = n <= a ? [1, a] : n <= b ? [a + 1, b] : [b + 1, size[lv]];
      return lv + 0.9 * (hi > lo ? (n - lo) / (hi - lo) : 0);
    };
    return [...problems].sort((p, q) => at(p) - at(q) || num(p) - num(q));
  };
  const blank = () => ({
    v: 1, from: 1, seen: {}, served: 0, sinceReview: 0, wrong: {}, log: [], days: {}, ideas: {}, xp: 0, goal: 60, cur: null, size: 0,
  });
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  class Engine {
    constructor(problems, storage, now) {
      this.list = inOrder(problems);
      this.byId = Object.fromEntries(problems.map((p) => [p.id, p]));
      this.storage = storage;
      this.now = now || (() => new Date());
      this.saveError = false;
      this.s = this.grow(blank());
      this.load();
    }
    load() {
      let raw = null;
      try { raw = this.storage && this.storage.getItem(KEY); } catch (e) { this.saveError = true; }
      if (!raw) return;
      try { this.s = this.check(JSON.parse(raw)); } catch (e) {
        // 읽을 수 없는 기록은 덮어쓰지 않도록 따로 보관한다
        try { this.storage.setItem(KEY + "-broken", raw); } catch (e2) { /* 저장 공간 없음 */ }
      }
    }
    save() {
      try { this.storage.setItem(KEY, JSON.stringify(this.s)); this.saveError = false; } catch (e) { this.saveError = true; }
    }
    check(o) {
      const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
      if (!isObj(o) || o.v !== 1 || !Array.isArray(o.log) || !["seen", "wrong", "days", "ideas"].every((k) => isObj(o[k]))) throw new Error("bad");
      if (!["from", "served", "sinceReview", "xp", "goal"].every((k) => Number.isFinite(o[k]))) throw new Error("bad");
      for (const d of Object.values(o.days)) if (!isObj(d) || !Number.isFinite(d.sec) || !Number.isFinite(d.n)) throw new Error("bad");
      for (const w of Object.values(o.wrong)) if (!isObj(w) || !Number.isFinite(w.due)) throw new Error("bad");
      const s = Object.assign(blank(), o);
      for (const id of Object.keys(s.wrong)) if (!this.byId[id]) delete s.wrong[id];
      for (const k of Object.keys(s.ideas)) if (!this.byId[s.ideas[k]]) delete s.ideas[k];
      s.log = s.log.filter((l) => isObj(l) && this.byId[l.id]);
      const c = s.cur;
      if (c && !(this.byId[c.id] && Array.isArray(c.picks) && Number.isFinite(c.sec))) s.cur = null;
      return this.grow(s);
    }
    // 문제가 늘어난 뒤에 예전 기록을 열면, 이미 지나온 단계로 되돌아가지 않고 하던 단계에서 이어 간다
    grow(s) {
      const before = s.size || 110; // 1차 버전은 110문제였고 size를 적지 않았다
      if (s.log.length && before < this.list.length && Object.keys(s.seen).length < before) {
        const last = [...s.log].reverse().find((l) => !l.rv);
        if (last) s.from = Math.max(s.from, levelOf(last.id));
      }
      s.size = this.list.length;
      return s;
    }
    skipped() { return this.list.filter((p) => levelOf(p.id) < this.s.from && !this.s.seen[p.id]); }

    // ---------- 다음 문제 ----------
    nextNew() { return this.list.find((p) => levelOf(p.id) >= this.s.from && !this.s.seen[p.id]); }
    nextReview(force) {
      return Object.entries(this.s.wrong)
        .filter(([, w]) => force || w.due <= this.s.served)
        .sort((a, b) => a[1].due - b[1].due)[0];
    }
    current() {
      if (this.s.cur) return this.s.cur;
      const fresh = this.nextNew();
      let review = null;
      if (!fresh) review = this.nextReview(true);
      else if (this.s.sinceReview >= NEW_PER_REVIEW) review = this.nextReview(false);
      if (!fresh && !review) return null;
      const id = review ? review[0] : fresh.id;
      const p = this.byId[id];
      const order = p.opt ? p.opt.map((_, i) => i) : null;
      if (order) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      this.s.cur = { id, review: !!review, variant: !!(review && p.v && review[1].stage === 0), order, picks: [], text: "", wrong: false, hints: 0, sol: false, right: false, done: false, sec: 0 };
      this.save();
      return this.s.cur;
    }
    problem(cur) {
      const p = this.byId[cur.id];
      if (!cur.variant) return p;
      return { ...p, dom: p.dom, alt: undefined, ...p.v, h: "비슷한 문제의 첫 줄을 떠올려 보세요. " + p.h };
    }

    // ---------- 답과 힌트 ----------
    miss() { const c = this.s.cur; if (!c.done) { c.wrong = true; this.save(); } }
    hint() { const c = this.s.cur; c.hints++; this.save(); }
    right() { const c = this.s.cur; if (!c.done) { c.right = true; this.settle(); } }
    solution() { const c = this.s.cur; if (!c.done) { c.sol = true; this.settle(); } }
    settle() {
      const s = this.s, c = s.cur, p = this.byId[c.id];
      const clean = c.right && !c.wrong;
      const lv = levelOf(c.id);
      c.done = true;
      c.gain = c.hints || c.sol ? lv * 5 : lv * 10;
      s.xp += c.gain;
      s.served++;
      s.seen[c.id] = 1;
      s.sinceReview = c.review ? 0 : s.sinceReview + 1;
      if (clean) {
        const w = s.wrong[c.id];
        if (w && w.stage === 0) s.wrong[c.id] = { stage: 1, due: s.served + SECOND_GAP };
        else if (w) { delete s.wrong[c.id]; c.cleared = true; }
      } else s.wrong[c.id] = { stage: 0, due: s.served + FIRST_GAP };
      if (c.right && !s.ideas[p.idea]) { s.ideas[p.idea] = c.id; c.newIdea = true; }
      s.log.push({ id: c.id, rv: c.review ? 1 : 0, ok: clean ? 1 : 0, h: c.hints, sec: Math.round(c.sec), t: this.now().getTime() });
      this.today().n++;
      this.save();
    }
    advance() { this.s.cur = null; return this.current(); }
    moveTo(level) { this.s.from = level; this.s.cur = null; this.save(); }

    // ---------- 시간과 연속 학습일 ----------
    today() { const k = dayKey(this.now()); return this.s.days[k] || (this.s.days[k] = { sec: 0, n: 0 }); }
    tick(sec) {
      const d = this.today();
      const before = d.sec;
      d.sec += sec;
      if (this.s.cur && !this.s.cur.done) this.s.cur.sec += sec;
      const goal = this.s.goal * 60;
      return before < goal && d.sec >= goal;
    }
    // 하루 20분 이상이면 이어지고, 일주일에 하루는 쉬어도 끊기지 않는다
    streak() {
      const d = this.now();
      const done = (x) => ((this.s.days[dayKey(x)] || {}).sec || 0) >= STREAK_SEC;
      let n = done(d) ? 1 : 0;
      let sinceRest = 7;
      for (;;) {
        d.setDate(d.getDate() - 1);
        if (done(d)) { n++; sinceRest++; } else if (sinceRest >= 6) sinceRest = 0; else return n;
        if (sinceRest === 0) {
          const before = new Date(d);
          before.setDate(before.getDate() - 1);
          if (!done(before)) return n;
        }
      }
    }

    // ---------- 모아 보기 ----------
    cells() {
      const out = {};
      for (const p of this.list) {
        const lv = levelOf(p.id);
        const L = out[lv] || (out[lv] = []);
        if (!L.length || L[L.length - 1].ids.length === 10) L.push({ ids: [], seen: 0 });
        const c = L[L.length - 1];
        c.ids.push(p.id);
        if (this.s.seen[p.id]) c.seen++;
      }
      return out;
    }
    levelStats() {
      const out = {};
      for (const l of this.s.log) {
        if (l.rv) continue;
        const lv = levelOf(l.id);
        const o = out[lv] || (out[lv] = { n: 0, ok: 0, inputN: 0, inputSec: 0 });
        o.n++;
        o.ok += l.ok;
        if (this.byId[l.id].type === "input") { o.inputN++; o.inputSec += l.sec; }
      }
      return out;
    }
    exportText() { return JSON.stringify({ app: "jeokbun", saved: this.now().toISOString(), data: this.s }); }
    importText(text) {
      const o = JSON.parse(text);
      if (!o || o.app !== "jeokbun") throw new Error("bad");
      this.s = this.check(o.data);
      this.save();
    }
    reset() { this.s = this.grow(blank()); this.save(); }
  }

  root.Engine = Engine;
  root.levelOf = levelOf;
  root.dayKey = dayKey;
  if (typeof module !== "undefined") module.exports = { Engine, levelOf, dayKey };
})(typeof window !== "undefined" ? window : globalThis);
