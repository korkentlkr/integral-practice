// 수식 읽기(parse), 계산(evaluate), 화면 표시(MathML), 채점(grade)
(function (root) {
  "use strict";

  const FUNCS = ["arcsinh", "arcsin", "arccos", "arctan", "asinh", "asin", "acos", "atan",
    "sinh", "cosh", "tanh", "sin", "cos", "tan", "sec", "csc", "cot", "ln", "log", "exp",
    "sqrt", "cbrt", "abs", "floor", "max", "min"];
  const DISPLAY_FUNCS = ["int", "sum", "bar"];
  const ALIAS = { asinh: "arcsinh", asin: "arcsin", acos: "arccos", atan: "arctan", log: "ln" };
  const INVERSE = { sin: "arcsin", cos: "arccos", tan: "arctan" };
  const POWER_NAME = ["sin", "cos", "tan", "sec", "csc", "cot"];
  const SUPERS = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  const GREEK = { theta: "θ", alpha: "α" };

  class MathError extends Error {}

  // ---------- 낱말 나누기 ----------
  function tokenize(src, display) {
    const s = src.replace(/[−–]/g, "-").replace(/[×·∙]/g, "*").replace(/÷/g, "/").replace(/π/g, "pi ").replace(/∞/g, "inf ");
    const names = (display ? DISPLAY_FUNCS : []).concat(FUNCS).sort((a, b) => b.length - a.length);
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = /^(\d+(\.\d*)?|\.\d+)/.exec(s.slice(i));
      if (num && !s.startsWith("...", i)) { out.push({ t: "num", v: num[0] }); i += num[0].length; continue; }
      if (SUPERS[c]) {
        let d = "";
        while (i < s.length && SUPERS[s[i]]) d += SUPERS[s[i++]];
        out.push({ t: "^" }, { t: "num", v: d });
        continue;
      }
      if (c === "√") { out.push({ t: "root", v: "sqrt" }); i++; continue; }
      if (c === "∛") { out.push({ t: "root", v: "cbrt" }); i++; continue; }
      if (/[a-zA-Z]/.test(c)) {
        const rest = s.slice(i);
        const low = rest.toLowerCase();
        const f = names.find((n) => low.startsWith(n));
        if (f) { out.push({ t: "fn", v: ALIAS[f] || f }); i += f.length; continue; }
        if (low.startsWith("pi")) { out.push({ t: "const", v: "pi" }); i += 2; continue; }
        if (low.startsWith("inf")) { out.push({ t: "const", v: "inf" }); i += 3; continue; }
        if (display) {
          const g = Object.keys(GREEK).find((n) => rest.startsWith(n));
          if (g) { out.push({ t: "sym", v: GREEK[g] }); i += g.length; continue; }
          if (/^d[a-zA-Z]/.test(rest)) { out.push({ t: "diff", v: rest[1] }); i += 2; continue; }
        }
        if (c === "e") out.push({ t: "const", v: "e" });
        else if (display) out.push({ t: "sym", v: c });
        else if (c === "x" || c === "X") out.push({ t: "sym", v: "x" });
        else if (c === "c" || c === "C") out.push({ t: "const", v: "C" });
        else throw new MathError(`‘${c}’은(는) 쓸 수 없는 글자예요.`);
        i++;
        continue;
      }
      if (display) {
        const two = ["...", "->", "=>", "<=", ">=", "!="].find((o) => s.startsWith(o, i));
        if (two) {
          out.push(two === "..." ? { t: "dots" } : { t: "rel", v: { "->": "→", "=>": "⇒", "<=": "≤", ">=": "≥", "!=": "≠" }[two] });
          i += two.length;
          continue;
        }
        if ("=<>".includes(c)) { out.push({ t: "rel", v: c }); i++; continue; }
        if (c === "_") { out.push({ t: "_" }); i++; continue; }
      }
      if ("+-*/^()|,;".includes(c)) { out.push({ t: c === ";" ? "," : c }); i++; continue; }
      if (c === "[" || c === "{") { out.push({ t: "(" }); i++; continue; }
      if (c === "]" || c === "}") { out.push({ t: ")" }); i++; continue; }
      throw new MathError(`‘${c}’은(는) 쓸 수 없는 기호예요.`);
    }
    return out;
  }

  // ---------- 식 읽기 ----------
  function parse(src, opt) {
    const display = !!(opt && opt.display);
    const tk = tokenize(src, display);
    let p = 0;
    let bars = 0;
    const peek = () => tk[p] || { t: "end" };
    const eat = (t) => { if (peek().t !== t) throw new MathError(t === ")" ? "괄호가 닫히지 않았어요." : "식이 아직 완성되지 않았어요."); return tk[p++]; };

    function startsAtom(tok) {
      if (["num", "sym", "const", "fn", "root", "(", "diff", "dots"].includes(tok.t)) return true;
      return tok.t === "|" && bars === 0;
    }
    function relation() {
      const first = display && peek().t === "rel" ? { k: "empty" } : sum();
      if (peek().t !== "rel") return first;
      const parts = [first];
      while (peek().t === "rel") { parts.push(tk[p++].v); parts.push(sum()); }
      return { k: "rel", a: parts };
    }
    function sum() {
      const neg = peek().t === "-"; // 맨 앞의 빼기는 항 전체에 붙는다
      if (neg) p++;
      const a = [{ s: neg ? "-" : "+", n: term() }];
      while (peek().t === "+" || peek().t === "-") { const s = tk[p++].t; a.push({ s, n: term() }); }
      if (a.length === 1) return neg ? { k: "neg", a: a[0].n } : a[0].n;
      return { k: "add", a };
    }
    function term() {
      let left = unary();
      for (;;) {
        const t = peek();
        if (t.t === "*") { p++; left = { k: "mul", a: left, b: unary(), dot: true }; }
        else if (t.t === "/") { p++; left = { k: "div", a: left, b: unary() }; }
        else if (startsAtom(t)) left = { k: "mul", a: left, b: power() };
        else return left;
      }
    }
    function unary() {
      if (peek().t === "-") { p++; return { k: "neg", a: unary() }; }
      if (peek().t === "+") { p++; return unary(); }
      return power();
    }
    function power() {
      const base = atom();
      if (peek().t === "^") { p++; return { k: "pow", a: base, b: exponent() }; }
      return base;
    }
    function exponent() {
      if (peek().t === "-") { p++; return { k: "neg", a: exponent() }; }
      return power();
    }
    function group() {
      const keep = bars;
      bars = 0;
      eat("(");
      const args = [relation()];
      while (peek().t === ",") { p++; args.push(relation()); }
      eat(")");
      bars = keep;
      return args;
    }
    function atom() {
      const t = peek();
      if (t.t === "num") { p++; return { k: "num", s: t.v }; }
      if (t.t === "dots") { p++; return { k: "sym", n: "⋯" }; }
      if (t.t === "diff") { p++; return { k: "diff", n: t.v }; }
      if (t.t === "const") { p++; return { k: "const", n: t.v }; }
      if (t.t === "sym") {
        p++;
        const node = { k: "sym", n: t.v };
        if (peek().t === "_") { p++; node.sub = peek().t === "(" ? group()[0] : atom(); }
        if (display && "fgFGIJ".includes(t.v) && peek().t === "(") return { k: "call", a: node, b: { k: "tuple", a: group() } };
        return node;
      }
      if (t.t === "(") { const g = group(); if (g.length === 1) return display && g[0].k === "add" ? { ...g[0], keep: true } : g[0]; if (display) return { k: "tuple", a: g }; throw new MathError("쉼표를 쓸 수 없는 자리예요."); }
      if (t.t === "|") {
        p++;
        bars++;
        const inner = relation();
        eat("|");
        bars--;
        return { k: "fn", n: "abs", a: [inner] };
      }
      if (t.t === "root") { p++; return { k: "fn", n: t.v, a: [atom()] }; }
      if (t.t === "fn") {
        p++;
        let name = t.v;
        let ex = null;
        if (peek().t === "^") { p++; ex = exponent(); }
        if (ex && ex.k === "neg" && ex.a.k === "num" && ex.a.s === "1" && INVERSE[name]) { name = INVERSE[name]; ex = null; }
        let args;
        if (peek().t === "(") args = group();
        else {
          let arg = power();
          // sin x e^x은 sin(x)와 e^x의 곱으로 읽는다
          while (["num", "sym", "const"].includes(peek().t) && !(peek().v === "e" && has(arg, (m) => m.k === "sym"))) arg = { k: "mul", a: arg, b: power() };
          args = [arg];
        }
        if (!display && args.length !== (name === "max" || name === "min" ? 2 : 1)) throw new MathError("함수에 넣은 값의 개수가 맞지 않아요.");
        const node = { k: "fn", n: name, a: args };
        return ex ? { k: "pow", a: node, b: ex } : node;
      }
      throw new MathError("식이 아직 완성되지 않았어요.");
    }

    if (!tk.length) throw new MathError("답을 입력해 주세요.");
    const tree = relation();
    if (p < tk.length) throw new MathError(peek().t === ")" ? "닫는 괄호가 하나 더 많아요." : "식을 다시 확인해 주세요.");
    return tree;
  }

  // ---------- 계산: [값, 미분값]을 함께 구한다 ----------
  // absLog가 참이면 ln u를 ln|u|로 본다(절댓값을 생략한 답도 인정).
  function evaluate(n, env) {
    const E = (m) => evaluate(m, env);
    switch (n.k) {
      case "num": return [parseFloat(n.s), 0];
      case "sym": if (n.n === "x" && !n.sub) return [env.x, 1]; return [NaN, NaN];
      case "const": return [{ pi: Math.PI, e: Math.E, C: 0.7316849, inf: Infinity }[n.n], 0];
      case "neg": { const a = E(n.a); return [-a[0], -a[1]]; }
      case "add": return n.a.reduce((r, q) => { const v = E(q.n); const g = q.s === "-" ? -1 : 1; return [r[0] + g * v[0], r[1] + g * v[1]]; }, [0, 0]);
      case "mul": { const a = E(n.a), b = E(n.b); return [a[0] * b[0], a[1] * b[0] + a[0] * b[1]]; }
      case "div": { const a = E(n.a), b = E(n.b); return [a[0] / b[0], (a[1] * b[0] - a[0] * b[1]) / (b[0] * b[0])]; }
      case "pow": {
        const a = E(n.a), b = E(n.b);
        if (b[1] === 0) {
          if (b[0] === 0) return [1, 0];
          const v = Math.pow(a[0], b[0]);
          return [v, a[1] === 0 ? 0 : b[0] * Math.pow(a[0], b[0] - 1) * a[1]];
        }
        const v = Math.pow(a[0], b[0]);
        return [v, v * (b[1] * Math.log(a[0]) + (b[0] * a[1]) / a[0])];
      }
      case "fn": {
        const u = E(n.a[0]), v = u[0], d = u[1];
        const R = (val, der) => [val, d === 0 ? 0 : der * d];
        switch (n.n) {
          case "sin": return R(Math.sin(v), Math.cos(v));
          case "cos": return R(Math.cos(v), -Math.sin(v));
          case "tan": return R(Math.tan(v), 1 / Math.cos(v) ** 2);
          case "sec": return R(1 / Math.cos(v), Math.sin(v) / Math.cos(v) ** 2);
          case "csc": return R(1 / Math.sin(v), -Math.cos(v) / Math.sin(v) ** 2);
          case "cot": return R(Math.cos(v) / Math.sin(v), -1 / Math.sin(v) ** 2);
          case "arcsin": return R(Math.asin(v), 1 / Math.sqrt(1 - v * v));
          case "arccos": return R(Math.acos(v), -1 / Math.sqrt(1 - v * v));
          case "arctan": return R(Math.atan(v), 1 / (1 + v * v));
          case "sinh": return R(Math.sinh(v), Math.cosh(v));
          case "cosh": return R(Math.cosh(v), Math.sinh(v));
          case "tanh": return R(Math.tanh(v), 1 / Math.cosh(v) ** 2);
          case "arcsinh": return R(Math.asinh(v), 1 / Math.sqrt(1 + v * v));
          case "ln": return R(Math.log(env.absLog ? Math.abs(v) : v), 1 / v);
          case "exp": return R(Math.exp(v), Math.exp(v));
          case "sqrt": return R(Math.sqrt(v), 0.5 / Math.sqrt(v));
          case "cbrt": return R(Math.cbrt(v), 1 / (3 * Math.cbrt(v) ** 2));
          case "abs": return R(Math.abs(v), Math.sign(v));
          case "floor": return [Math.floor(v), 0];
          case "max": { const w = E(n.a[1]); return v >= w[0] ? u : w; }
          case "min": { const w = E(n.a[1]); return v <= w[0] ? u : w; }
        }
      }
    }
    return [NaN, NaN];
  }

  function has(n, test) {
    if (!n || typeof n !== "object") return false;
    if (Array.isArray(n)) return n.some((m) => has(m, test));
    if (n.k && test(n)) return true;
    return ["a", "b", "n"].some((key) => typeof n[key] === "object" && has(n[key], test));
  }

  // ---------- 채점 ----------
  // 결과: ok(정답) / wrong(오답) / ask(오답으로 세지 않고 다시 쓰도록 안내)
  function grade(problem, text) {
    let tree;
    try { tree = parse(text); } catch (e) {
      if (e instanceof MathError) return { r: "ask", msg: e.message };
      throw e;
    }
    const usesX = has(tree, (m) => m.k === "sym");
    if (problem.hi !== undefined) {
      if (usesX) return { r: "ask", msg: "정적분의 답은 숫자예요. x가 없는 값으로 써 주세요." };
      if (has(tree, (m) => m.k === "const" && m.n === "C")) return { r: "ask", msg: "정적분의 답에는 C가 필요 없어요. 값만 써 주세요." };
      const v = evaluate(tree, { x: NaN })[0];
      const want = evaluate(parse(problem.ans), { x: NaN })[0];
      if (!Number.isFinite(v)) return { r: "ask", msg: "값을 계산할 수 없는 식이에요. 다시 확인해 주세요." };
      if (Math.abs(v - want) <= 1e-9 * Math.max(1, Math.abs(want))) return { r: "ok" };
      if (has(tree, (m) => m.k === "num" && m.s.includes("."))) return { r: "ask", msg: "소수 대신 π/4, ln 2처럼 정확한 값으로 써 주세요." };
      return { r: "wrong" };
    }
    const f = parse(problem.f);
    const [lo, hi] = problem.dom || [0.15, 2.9];
    let used = 0;
    let total = 0;
    for (let i = 0; i < 25; i++) {
      const x = lo + (hi - lo) * ((i * 0.6180339887 + 0.137) % 1);
      const want = evaluate(f, { x, absLog: false })[0];
      if (!Number.isFinite(want) || Math.abs(want) > 1e6) continue;
      total++;
      const got = evaluate(tree, { x, absLog: true });
      if (!Number.isFinite(got[0]) || !Number.isFinite(got[1])) continue;
      used++;
      if (Math.abs(got[1] - want) > 1e-6 * Math.max(1, Math.abs(want))) return { r: "wrong" };
    }
    if (used < Math.min(6, total)) return { r: "ask", msg: "값을 계산할 수 없는 식이에요. 루트나 로그 안을 확인해 주세요." };
    return { r: "ok" };
  }

  // ---------- 화면 표시(MathML) ----------
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const mo = (s, attr) => `<mo${attr ? " " + attr : ""}>${esc(s)}</mo>`;
  const row = (s) => `<mrow>${s}</mrow>`;
  const paren = (s) => row(mo("(", 'lspace="0" rspace="0"') + s + mo(")", 'lspace="0" rspace="0"'));
  const THIN = '<mspace width="0.17em"/>';

  function level(n) {
    if (n.k === "rel") return 0;
    if (n.k === "add" || n.k === "neg") return 1;
    if (n.k === "mul") return 2;
    if (n.k === "fn" && (n.n === "int" || n.n === "sum")) return 2;
    if (n.k === "div") return 3;
    if (n.k === "pow") return 4;
    if (n.k === "fn" && !["sqrt", "cbrt", "abs", "floor", "bar"].includes(n.n)) return 3;
    return 5;
  }
  const isNamed = (n) => n.k === "fn" && !["sqrt", "cbrt", "abs", "floor", "bar"].includes(n.n);
  const first = (n) => (n.k === "mul" ? first(n.a) : n.k === "pow" ? first(n.a) : n);
  const last = (n) => (n.k === "mul" ? last(n.b) : n);
  const startsNamed = (n) => { const f = first(n); return isNamed(f) || f.k === "diff"; };
  const wrap = (n, min) => (level(n) < min ? paren(show(n)) : show(n));

  function simpleArg(a) {
    if (["num", "sym", "const"].includes(a.k)) return true;
    if (a.k === "fn") return ["sqrt", "cbrt", "abs"].includes(a.n);
    if (a.k === "pow") return simpleArg(a.a) && ["sym", "const"].includes(a.a.k);
    if (a.k === "mul") return !a.dot && simpleArg(a.a) && simpleArg(a.b) || (a.a.k === "num" && simpleArg(a.b));
    return false;
  }

  function show(n) {
    switch (n.k) {
      case "num": return `<mn>${esc(n.s)}</mn>`;
      case "sym": return n.sub ? `<msub><mi>${esc(n.n)}</mi>${row(show(n.sub))}</msub>` : `<mi>${esc(n.n)}</mi>`;
      case "const": return n.n === "inf" ? "<mi>∞</mi>" : n.n === "pi" ? "<mi>π</mi>" : `<mi>${n.n}</mi>`;
      case "diff": return row(`<mi>d</mi><mi>${esc(n.n)}</mi>`);
      case "tuple": return paren(n.a.map(show).join(mo(",")));
      case "call": return row(show(n.a) + show(n.b));
      case "rel": return row(n.a.map((m) => (typeof m === "string" ? mo(m) : show(m))).join(""));
      case "neg": return row(mo("−", 'form="prefix"') + wrap(n.a, 2));
      case "add": return row(n.a.map((q, i) => (i || q.s === "-" ? mo(q.s === "-" ? "−" : "+") : "") + (q.n.keep ? paren(show(q.n)) : i || q.s === "-" ? wrap(q.n, 2) : show(q.n))).join(""));
      case "mul": {
        const l = last(n.a), r = first(n.b);
        const plain = (m) => m.k === "pow" || m.k === "sym" || (m.k === "num" && m.s === "1");
        const needDot = (n.dot && (l.k === "div" || l.k === "sym") && r.k === "div") || (n.dot && plain(l) && (plain(r) || l.k === "num")) || (r.k === "num" && (l.k === "num" || n.dot));
        const left = level(n.a) < 2 ? paren(show(n.a)) : show(n.a);
        const right = level(n.b) < 2 || n.b.k === "neg" ? paren(show(n.b)) : show(n.b);
        const gap = needDot ? mo("·") : startsNamed(n.b) || isNamed(l) || l.k === "div" ? THIN : "";
        return row(left + gap + right);
      }
      case "div": return `<mfrac>${row(show(n.a))}${row(show(n.b))}</mfrac>`;
      case "pow": {
        if (n.a.k === "fn" && POWER_NAME.includes(n.a.n)) return row(`<msup><mi>${n.a.n}</mi>${row(show(n.b))}</msup>` + fnArg(n.a.a[0]));
        return `<msup>${row(wrap(n.a, 5))}${row(show(n.b))}</msup>`;
      }
      case "fn": {
        const a = n.a;
        if (n.n === "sqrt") return `<msqrt>${show(a[0])}</msqrt>`;
        if (n.n === "cbrt") return `<mroot>${row(show(a[0]))}<mn>3</mn></mroot>`;
        if (n.n === "abs") return row(mo("|", 'form="prefix" stretchy="true"') + show(a[0]) + mo("|", 'form="postfix" stretchy="true"'));
        if (n.n === "floor") return row(mo("⌊") + show(a[0]) + mo("⌋"));
        if (n.n === "exp") return `<msup><mi>e</mi>${row(show(a[0]))}</msup>`;
        if (n.n === "max" || n.n === "min") return row(`<mi>${n.n}</mi>` + paren(a.map(show).join(mo(","))));
        if (n.n === "int") {
          const sign = mo("∫", 'largeop="true"');
          const v = a[1] ? show(a[1]) : "<mi>x</mi>";
          const s = a[2] ? `<msubsup>${sign}${row(show(a[2]))}${row(show(a[3]))}</msubsup>` : sign;
          return row(s + wrap(a[0], 2) + THIN + `<mi>d</mi>` + v);
        }
        if (n.n === "sum") return row(`<munderover>${mo("∑", 'largeop="true" movablelimits="false"')}${row(show(a[1]) + mo("=") + show(a[2]))}${row(show(a[3]))}</munderover>` + wrap(a[0], 2));
        if (n.n === "bar") return row(mo("[") + show(a[0]) + `<msubsup>${mo("]")}${row(show(a[1]))}${row(show(a[2]))}</msubsup>`);
        return row(`<mi>${n.n}</mi>` + fnArg(a[0]));
      }
    }
    return "";
  }
  function fnArg(a) {
    if (a.k === "fn" && a.n === "abs") return show(a);
    return simpleArg(a) ? THIN + show(a) : paren(show(a));
  }

  function mathml(src, block) {
    const tree = typeof src === "string" ? parse(src, { display: true }) : src;
    return `<math${block ? ' display="block"' : ""}>${block ? `<mstyle displaystyle="true">${show(tree)}</mstyle>` : show(tree)}</math>`;
  }
  // 본문 속 $수식$을 바꿔 준다. $$…$$는 크게 표시한다.
  function rich(text) {
    return text.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/).map((s) => {
      if (s.startsWith("$$")) return `<span class="big">${mathml(s.slice(2, -2), true)}</span>`;
      if (s.startsWith("$")) return mathml(s.slice(1, -1), false);
      return esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    }).join("");
  }
  function integralOf(p) {
    const f = p.show || p.f;
    return p.hi !== undefined ? `int(${f};x;${p.lo};${p.hi})` : `int(${f})`;
  }

  root.M = { parse, evaluate, grade, mathml, rich, integralOf, MathError };
  if (typeof module !== "undefined") module.exports = root.M;
})(typeof window !== "undefined" ? window : globalThis);
