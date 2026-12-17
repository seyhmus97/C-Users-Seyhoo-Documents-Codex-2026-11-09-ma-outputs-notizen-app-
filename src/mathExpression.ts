export type MathNode =
  | { kind: "number"; value: number }
  | { kind: "x" }
  | { kind: "param"; name: string }
  | { kind: "unary"; op: "+" | "-"; value: MathNode }
  | { kind: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: MathNode; right: MathNode }
  | { kind: "function"; name: string; value: MathNode };

type Token = { type: "number" | "name" | "op" | "paren"; value: string };

const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, log10: Math.log10,
  floor: Math.floor, ceil: Math.ceil, round: Math.round,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
};
const SUPERSCRIPT: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };
const WORDS = [...Object.keys(FUNCTIONS), "pi", "x", "e"].sort((a, b) => b.length - a.length);
/** „xsin“ → x, sin · „2xe“ bleibt 2, x, e: zusammengeschriebene Namen in bekannte Wörter zerlegen. */
const splitName = (name: string, params = false): string[] | null => {
  if (!name) return [];
  for (const w of WORDS) if (name.startsWith(w)) { const rest = splitName(name.slice(w.length), params); if (rest) return [w, ...rest]; }
  if (params) { const rest = splitName(name.slice(1), params); if (rest) return [name[0], ...rest]; } // ein Buchstabe ohne Bedeutung = Regler (a, b, A …)
  return null;
};

const tokenize = (source: string, params = false): Token[] => {
  const cleaned = source
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => "^(" + [...m].map((c) => SUPERSCRIPT[c]).join("") + ")")
    .replace(/√\s*\(/g, "sqrt(").replace(/√\s*([A-Za-z0-9.]+)/g, "sqrt($1)")
    .replace(/\|([^|]+)\|/g, "abs($1)")
    .replace(/[−–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/")
    .replace(/π/g, "pi").replace(/(\d),(\d)/g, "$1.$2")
    .replace(/^\s*(?:f\s*\(\s*x\s*\)|y)\s*=\s*/i, "");
  const tokens: Token[] = [];
  const re = /\s*(\d+(?:\.\d*)?|\.\d+|[A-Za-z]+|[()+\-*/^,])/gy;
  let offset = 0;
  while (offset < cleaned.length) {
    re.lastIndex = offset;
    const match = re.exec(cleaned);
    if (!match) {
      if (/^\s*$/.test(cleaned.slice(offset))) break;
      throw new Error(`Unbekanntes Zeichen „${cleaned[offset]}“`);
    }
    const value = match[1], lower = value.toLowerCase();
    if (/^[A-Za-z]+$/.test(value) && !FUNCTIONS[lower] && !["x", "pi", "e"].includes(lower)) {
      const parts = splitName(lower, params);
      // Regler behalten Groß-/Kleinschreibung (A und a sind zwei verschiedene Werte)
      if (parts && params) { let o = 0; for (let k = 0; k < parts.length; k++) { if (parts[k].length === 1 && !["x", "e"].includes(parts[k])) parts[k] = value[o]; o += parts[k].length; } }
      if (parts) { for (const w of parts) tokens.push({ type: "name", value: w }); offset = re.lastIndex; continue; }
    }
    const type: Token["type"] = /^\d|^\./.test(value) ? "number" : /^[a-z]/i.test(value) ? "name" : value === "(" || value === ")" ? "paren" : "op";
    tokens.push({ type, value: type === "name" ? lower : value });
    offset = re.lastIndex;
  }
  const expanded: Token[] = [];
  const isParam = (t: Token) => params && t.value.length === 1;
  const endsAtom = (t?: Token) => !!t && (t.type === "number" || (t.type === "name" && (["x", "pi", "e"].includes(t.value) || isParam(t))) || t.value === ")");
  const startsAtom = (t?: Token) => !!t && (t.type === "number" || (t.type === "name" && (["x", "pi", "e"].includes(t.value) || isParam(t) || !!FUNCTIONS[t.value])) || t.value === "(");
  for (const token of tokens) {
    const prev = expanded[expanded.length - 1];
    if (endsAtom(prev) && startsAtom(token)) expanded.push({ type: "op", value: "*" });
    expanded.push(token);
  }
  return expanded;
};

/** `params`: einzelne unbekannte Buchstaben (a, b, k, A …) sind erlaubt und werden zu Reglern. */
export const parseMathExpression = (source: string, params = false): MathNode => {
  const tokens = tokenize(source, params);
  if (!tokens.length) throw new Error("Gib eine Funktion ein, zum Beispiel x^2 oder sin(x).");
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  const expect = (value: string) => { if (take()?.value !== value) throw new Error(`„${value}“ fehlt.`); };

  const expression = (): MathNode => {
    let node = product();
    while (peek()?.value === "+" || peek()?.value === "-") {
      const op = take().value as "+" | "-"; node = { kind: "binary", op, left: node, right: product() };
    }
    return node;
  };
  const product = (): MathNode => {
    let node = unary();
    while (peek()?.value === "*" || peek()?.value === "/") {
      const op = take().value as "*" | "/"; node = { kind: "binary", op, left: node, right: unary() };
    }
    return node;
  };
  const unary = (): MathNode => {
    if (peek()?.value === "+" || peek()?.value === "-") return { kind: "unary", op: take().value as "+" | "-", value: unary() };
    return power();
  };
  const power = (): MathNode => {
    const left = primary();
    return peek()?.value === "^" ? (take(), { kind: "binary", op: "^", left, right: unary() }) : left;
  };
  const primary = (): MathNode => {
    const token = take();
    if (!token) throw new Error("Nach einem Rechenzeichen fehlt ein Wert.");
    if (token.type === "number") {
      const value = Number(token.value); if (!Number.isFinite(value)) throw new Error("Diese Zahl kann ich nicht lesen.");
      return { kind: "number", value };
    }
    if (token.value === "(") { const node = expression(); expect(")"); return node; }
    if (token.type === "name") {
      if (token.value === "x") return { kind: "x" };
      if (token.value === "pi") return { kind: "number", value: Math.PI };
      if (token.value === "e") return { kind: "number", value: Math.E };
      if (FUNCTIONS[token.value]) {
        if (peek()?.value === "(") { take(); const value = expression(); expect(")"); return { kind: "function", name: token.value, value }; }
        return { kind: "function", name: token.value, value: unary() }; // „sin x“, „ln x“ ohne Klammern
      }
      if (params && token.value.length === 1) return { kind: "param", name: token.value };
      throw new Error(`„${token.value}“ wird noch nicht unterstützt.`);
    }
    throw new Error(`Unerwartetes Zeichen „${token.value}“`);
  };

  const tree = expression();
  if (pos !== tokens.length) throw new Error(`„${tokens[pos].value}“ konnte nicht zugeordnet werden.`);
  return tree;
};

export const evaluateMathExpression = (node: MathNode, x: number, params?: Record<string, number>): number => {
  switch (node.kind) {
    case "number": return node.value;
    case "x": return x;
    case "param": return params?.[node.name] ?? 1;
    case "unary": return node.op === "-" ? -evaluateMathExpression(node.value, x, params) : evaluateMathExpression(node.value, x, params);
    case "function": return FUNCTIONS[node.name](evaluateMathExpression(node.value, x, params));
    case "binary": {
      const a = evaluateMathExpression(node.left, x, params), b = evaluateMathExpression(node.right, x, params);
      if (node.op === "+") return a + b;
      if (node.op === "-") return a - b;
      if (node.op === "*") return a * b;
      if (node.op === "/") return Math.abs(b) < 1e-14 ? NaN : a / b;
      return Math.pow(a, b);
    }
  }
};

/** Namen aller Regler (a, b, A …) eines Terms in der Reihenfolge ihres Auftretens. */
export const paramNames = (node: MathNode, out: string[] = []): string[] => {
  if (node.kind === "param") { if (!out.includes(node.name)) out.push(node.name); }
  else if (node.kind === "unary" || node.kind === "function") paramNames(node.value, out);
  else if (node.kind === "binary") { paramNames(node.left, out); paramNames(node.right, out); }
  return out;
};

/** Zahlen im Term als Regler: Position, Wert. Hochzahlen-Zeichen (²) und „log10“ bleiben außen vor. */
export const numberLiterals = (source: string): { at: number; len: number; value: number }[] =>
  [...source.matchAll(/(?<![A-Za-z\d.,])\d+(?:[.,]\d+)?/g)].map((m) => ({ at: m.index!, len: m[0].length, value: Number(m[0].replace(",", ".")) }));
/** Ersetzt eine Zahl im Term. Negatives wird geklammert bzw. mit dem Vorzeichen davor verrechnet (x - 3 → x + 2). */
export const replaceLiteral = (source: string, lit: { at: number; len: number }, value: number): string => {
  const num = String(Number(Math.abs(value).toFixed(3))), before = source.slice(0, lit.at), after = source.slice(lit.at + lit.len);
  if (value >= 0 || num === "0") return before + num + after;
  const sign = before.match(/([+\-−–])(\s*)$/);
  if (sign && /[\dA-Za-z)²³]\s*$/.test(before.slice(0, sign.index))) return before.slice(0, sign.index) + (sign[1] === "+" ? "-" : "+") + sign[2] + num + after;
  return `${before}(-${num})${after}`;
};

/** Numerische Trapezregel für eine eingegebene Funktion; liefert bei Polstellen/ungültigen Werten NaN. */
export const integrateMathNode = (node: MathNode, from: number, to: number, steps = 240): number => {
  if (!Number.isFinite(from) || !Number.isFinite(to) || !Number.isInteger(steps) || steps < 1 || steps > 10000) return NaN;
  if (from === to) return 0;
  const sign = to < from ? -1 : 1, a = Math.min(from, to), b = Math.max(from, to), dx = (b - a) / steps;
  let sum = 0, previous = evaluateMathExpression(node, a);
  if (!Number.isFinite(previous) || Math.abs(previous) > 1e8) return NaN;
  for (let i = 1; i <= steps; i++) {
    const next = evaluateMathExpression(node, a + i * dx);
    if (!Number.isFinite(next) || Math.abs(next) > 1e8) return NaN;
    sum += (previous + next) * dx / 2; previous = next;
  }
  return sign * sum;
};

export const functionExpressionFromText = (text: string): string | null => {
  const match = text.match(/(?:^|\n)\s*(?:f\s*\(\s*x\s*\)|y)\s*=\s*([^\n]+)/i);
  return match?.[1]?.trim() || null;
};

/**
 * Faltung (f * g)(t) = ∫ f(τ) · g(t − τ) dτ über τ ∈ [a, b], numerisch mit der Trapezregel (`steps` Teilstücke).
 * f wird einmal auf dem τ-Gitter ausgewertet; nicht definierte Werte (NaN, ±∞) zählen als 0 – so funktionieren auch
 * Funktionen mit begrenztem Träger (z. B. Rechteckimpulse). Liefert ein Ergebnis je t aus `ts`.
 */
export const convolve = (f: (x: number) => number, g: (x: number) => number, ts: number[], a: number, b: number, steps = 400): number[] => {
  const n = Math.max(2, Math.round(steps)), h = (b - a) / n, val = (y: number) => (Number.isFinite(y) ? y : 0);
  const tau = Array.from({ length: n + 1 }, (_, k) => a + k * h), fv = tau.map((x) => val(f(x)));
  return ts.map((t) => {
    let s = 0;
    for (let k = 0; k <= n; k++) { if (!fv[k]) continue; const w = k === 0 || k === n ? 0.5 : 1; s += w * fv[k] * val(g(t - tau[k])); }
    return s * h;
  });
};
