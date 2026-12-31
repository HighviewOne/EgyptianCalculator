/* Calculator logic with no DOM access, shared by calculator.js and the tests.
   Loaded as a classic script (ES modules don't load over file://), so the
   functions below are globals in the browser and module exports in Node. */

/* ── Egyptian numeral conversion ── */
const EGYPTIAN_GLYPHS = [
  { value: 1000000, glyph: '𓁨', name: 'astonished man' },
  { value: 100000,  glyph: '𓆐', name: 'tadpole' },
  { value: 10000,   glyph: '𓂭', name: 'pointing finger' },
  { value: 1000,    glyph: '𓆼', name: 'lotus flower' },
  { value: 100,     glyph: '𓍢', name: 'coiled rope' },
  { value: 10,      glyph: '𓎆', name: 'hobble' },
  { value: 1,       glyph: '𓏺', name: 'stroke' },
];

function toEgyptian(n) {
  if (!Number.isFinite(n) || n <= 0 || n > 9999999 || !Number.isInteger(n)) return '';
  let result = '';
  let remaining = n;
  for (const { value, glyph } of EGYPTIAN_GLYPHS) {
    const count = Math.floor(remaining / value);
    result += glyph.repeat(count);
    remaining -= count * value;
  }
  return result;
}

/* ── Egyptian unit fractions ── */
// Scribes wrote fractions as sums of distinct unit fractions, each 1/n drawn
// as the mouth sign 𓂋 over the numeral n (here it goes in front, to fit one
// line). A few fractions had signs of their own; this uses the one for 2/3,
// 𓂌, taking it out first whenever a fraction reaches it (5/6 = 2/3 + 1/6).
// The splits are a modern method's, not always the ones scribes chose.
const FRACTION_MARK = '𓂋';
const TWO_THIRDS = '𓂌';
const MAX_UNIT_FRACTIONS = 5;

// Closest fraction to x (0 < x < 1) with a denominator up to maxDen, found
// with continued fractions. Null if none matches to within floating-point noise.
function toFraction(x, maxDen = 10000) {
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let y = x;
  for (let i = 0; i < 64; i++) {
    const a = Math.floor(y);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (k1 > maxDen) return null;
    if (Math.abs(x - h1 / k1) <= 1e-9) return [h1, k1];
    y = 1 / (y - a);
  }
  return null;
}

// Denominators of num/den as distinct unit fractions, using the greedy
// (Fibonacci–Sylvester) method: 3/4 → [2, 4]. Null if it needs more than
// MAX_UNIT_FRACTIONS terms or a denominator too large for hieroglyphs.
function unitFractions(num, den) {
  let [n, d] = [BigInt(num), BigInt(den)];
  const dens = [];
  while (n > 0n) {
    const next = (d + n - 1n) / n;  // ceil(d / n)
    if (dens.length === MAX_UNIT_FRACTIONS || next > 9999999n) return null;
    dens.push(Number(next));
    // n/d − 1/next, reduced
    [n, d] = [n * next - d, d * next];
    const g = gcd(n, d);
    [n, d] = [n / g, d / g];
  }
  return dens;
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

// Whole part and unit fractions for a non-integer, or null if the fraction
// can't be written that way
function describeFraction(n) {
  const abs = Math.abs(n);
  const whole = Math.floor(abs);
  if (whole > 9999999) return null;
  const fraction = toFraction(abs - whole);
  if (!fraction) return null;
  let [num, den] = fraction;
  // Within noise of a whole number: nothing left to write as a fraction
  if (num === 0 || num === den) return null;
  // Take out 2/3 first when the fraction is at least that big
  const hasTwoThirds = 3 * num >= 2 * den;
  if (hasTwoThirds) [num, den] = [3 * num - 2 * den, 3 * den];
  const dens = num === 0 ? [] : unitFractions(num, den);
  if (!dens) return null;
  const glyphs = [
    toEgyptian(whole),
    ...(hasTwoThirds ? [TWO_THIRDS] : []),
    ...dens.map(d => FRACTION_MARK + toEgyptian(d)),
  ];
  const terms = [
    ...(whole ? [String(whole)] : []),
    ...(hasTwoThirds ? ['2/3'] : []),
    ...dens.map(d => '1/' + d),
  ];
  return {
    glyphs: glyphs.filter(Boolean).join(' '),
    note: (n < 0 ? 'negative · ' : '') + terms.join(' + '),
  };
}

/* ── Explaining the glyphs ── */
const formatCount = n => n.toLocaleString('en-US');

// Splits a glyph line from describeHieroglyph into labelled pieces for the
// hover/tap explanations, plus a reading of the whole line for screen
// readers. Whole numbers are labelled sign by sign; a unit fraction such
// as 𓂋𓏺𓏺𓏺 (1/3) is one piece, as is the 2/3 sign.
//   readGlyphs('𓆼𓍢𓍢') → {
//     parts: [{ text: '𓆼', label: 'lotus flower · 1,000' }, …],
//     reading: '1 × lotus flower (1,000), 2 × coiled rope (100)' }
// Spaces between terms come back as unlabelled { text: ' ' } parts.
function readGlyphs(glyphs) {
  const parts = [];
  const reading = [];
  const terms = glyphs.split(' ').filter(Boolean);
  terms.forEach((term, i) => {
    if (i) parts.push({ text: ' ' });
    if (term === TWO_THIRDS) {
      parts.push({ text: term, label: '2/3' });
      reading.push('2/3');
    } else if (term.startsWith(FRACTION_MARK)) {
      const den = [...term.slice(FRACTION_MARK.length)]
        .reduce((sum, g) => sum + EGYPTIAN_GLYPHS.find(e => e.glyph === g).value, 0);
      parts.push({ text: term, label: '1/' + den });
      reading.push('1/' + den);
    } else {
      for (const { value, glyph, name } of EGYPTIAN_GLYPHS) {
        const count = [...term].filter(g => g === glyph).length;
        if (!count) continue;
        for (let k = 0; k < count; k++) {
          parts.push({ text: glyph, label: `${name} · ${formatCount(value)}` });
        }
        reading.push(`${count} × ${name} (${formatCount(value)})`);
      }
    }
  });
  return { parts, reading: reading.join(', ') };
}

// Glyphs plus a short caveat when they can't show the number exactly:
// the Egyptian system has no zero, no negatives, and tops out below ten
// million. Decimals are rounded unless `fractions` asks for unit fractions.
function describeHieroglyph(n, { fractions = false } = {}) {
  if (!Number.isFinite(n)) return { glyphs: '', note: '' };
  // Describe the number as displayed: 4.35×100 is 434.99999999999994 inside
  // but shows as 435
  n = Number(formatNum(n));
  if (fractions && !Number.isInteger(n)) {
    const described = describeFraction(n);
    if (described) return described;
  }
  const rounded = Math.round(Math.abs(n));
  if (rounded > 9999999) return { glyphs: '', note: 'too large for hieroglyphs' };
  if (rounded === 0) {
    if (n === 0) return { glyphs: '', note: 'no hieroglyph for zero' };
    if (fractions) return { glyphs: '', note: 'rounds to 0 (no simple fraction)' };
    return { glyphs: '', note: describeFraction(n) ? 'less than 1 — try Unit fractions' : 'rounds to 0 — no hieroglyph for zero' };
  }
  const notes = [];
  if (n < 0) notes.push('negative');
  if (!Number.isInteger(n)) notes.push(fractions ? '≈ rounded (no simple fraction)' : '≈ rounded');
  return { glyphs: toEgyptian(rounded), note: notes.join(' · ') };
}

function formatNum(n) {
  if (Number.isNaN(n)) return "Can't divide by zero";
  if (!Number.isFinite(n)) return 'Too large';
  // Trim floating point noise. Twelve digits hides what subtraction leaves
  // behind (100−99.9); numbers too long for that keep the 15 digits a double
  // holds reliably, and beyond 15 the e+ form shows that digits are missing.
  const size = Math.abs(n);
  const trimmed = parseFloat(n.toPrecision(size >= 1e11 ? 15 : 12));
  return Math.abs(trimmed) >= 1e15 ? trimmed.toExponential() : trimmed.toString();
}

// Numbers (including the 1e+21 / 1.5e-8 forms formatNum emits), operators
// and parentheses. Returns null if anything else appears.
function tokenize(src) {
  const pattern = /((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([-+*/()])/y;
  const tokens = [];
  while (pattern.lastIndex < src.length) {
    const match = pattern.exec(src);
    if (!match) return null;
    tokens.push(match[1] !== undefined ? Number(match[1]) : match[2]);
  }
  return tokens;
}

// Recursive-descent evaluator, so typed input is never run as code:
//   sum     = product (('+' | '-') product)*
//   product = unary (('*' | '/') unary)*
//   unary   = '-' unary | primary
//   primary = number | '(' sum ')'
// Returns null for empty or unfinished input like "5+" or "(2", and NaN when
// anything is divided by zero.
function evalExpression(expr) {
  if (!expr) return null;
  const tokens = tokenize(expr.replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-'));
  if (!tokens) return null;
  let pos = 0;

  function sum() {
    let value = product();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++];
      const rhs = product();
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }
  function product() {
    let value = unary();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++];
      const rhs = unary();
      value = op === '*' ? value * rhs : rhs === 0 ? NaN : value / rhs;
    }
    return value;
  }
  function unary() {
    if (tokens[pos] === '-') { pos++; return -unary(); }
    return primary();
  }
  function primary() {
    const token = tokens[pos++];
    if (typeof token === 'number') return token;
    if (token === '(') {
      const value = sum();
      if (tokens[pos++] === ')') return value;
    }
    throw new SyntaxError('Unexpected ' + (token ?? 'end of input'));
  }

  try {
    const value = sum();
    return pos === tokens.length ? value : null;
  } catch {
    return null;
  }
}

/* ── Input editing: each takes the expression and returns the new one ── */
const OPS = '÷×−+';

// The number at the end of the expression, sign and exponent included
// ("-3" in "5×-3", "1e+21" in "2+1e+21"), or '' if it ends in an operator
function lastNumber(expr) {
  const match = expr.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/);
  return match ? match[0] : '';
}

// How many "(" are still waiting for a ")"
function openParens(expr) {
  let open = 0;
  for (const ch of expr) {
    if (ch === '(') open++;
    else if (ch === ')') open--;
  }
  return open;
}

// The expression with any unclosed brackets closed, as a phone calculator
// does for its preview and on "=": "(2+3" → "(2+3)"
function withClosedParens(expr) {
  return expr + ')'.repeat(Math.max(0, openParens(expr)));
}

// A number or "(" straight after a number or ")" means multiply: 2( → 2×(
const timesIfNeeded = expr => /[\d.)]$/.test(expr) ? expr + '×' : expr;

function withOpenParen(expr) {
  return timesIfNeeded(expr) + '(';
}

function withCloseParen(expr) {
  // Only close a bracket that's open, and only after a number or ")"
  return openParens(expr) > 0 && /[\d.)]$/.test(expr) ? expr + ')' : expr;
}

function withDigit(expr, digit) {
  // A result like 1e-8 is complete; more digits would land in the exponent
  if (lastNumber(expr).includes('e')) return expr;
  if (expr.endsWith(')')) expr += '×';
  // Replace a lone leading zero so "0" then "7" reads 7, not 07
  const current = expr.split(/[÷×−+(]/).pop();
  if (current === '0' || current === '-0') expr = expr.slice(0, -1);
  return expr + digit;
}

function withBackspace(expr) {
  // A result like 1e+21 goes as a whole; losing one character would leave
  // 1e+2, a very different number
  const num = lastNumber(expr);
  return expr.slice(0, num.includes('e') ? -num.length : -1);
}

function withOp(expr, op) {
  // Minus at the start, or straight after an operator or "(", negates the
  // next number
  const last = expr.slice(-1);
  if (op === '−' && (!expr || OPS.includes(last) || last === '(')) return expr + '-';
  // Drop a dangling negative sign and/or trailing operator, then add the new
  // one (an operator can't follow "(" directly)
  expr = expr.replace(/[÷×−+]?-$/, '').replace(/[÷×−+]$/, '');
  return expr && !expr.endsWith('(') ? expr + op : expr;
}

function withDecimal(expr) {
  if (lastNumber(expr).includes('e')) return expr;
  if (expr.endsWith(')')) expr += '×';
  // Only add dot if the current number segment doesn't already have one
  const last = expr.split(/[÷×−+(]/).pop();
  if (last === '' || last === '-') expr += '0';
  return last.includes('.') ? expr : expr + '.';
}

// The part of the expression inside the innermost bracket that's still
// open, or all of it if none is: "2×(50+10" → "50+10"
function openGroup(expr) {
  let depth = 0;
  for (let i = expr.length - 1; i >= 0; i--) {
    if (expr[i] === ')') depth++;
    else if (expr[i] === '(' && depth-- === 0) return expr.slice(i + 1);
  }
  return expr;
}

// The bracketed group at the end of the expression, with its negative sign if
// it has one ("-(2+3)" in "5×-(2+3)"), or '' if it doesn't end in ")"
function lastGroup(expr) {
  if (!expr.endsWith(')')) return '';
  let depth = 0;
  for (let i = expr.length - 1; i >= 0; i--) {
    if (expr[i] === ')') depth++;
    else if (expr[i] === '(' && --depth === 0) return expr.slice(expr[i - 1] === '-' ? i - 1 : i);
  }
  return '';
}

// Flips the sign of the last number or bracketed group only: 10+5 → 10+-5
function withSign(expr) {
  const term = lastNumber(expr) || lastGroup(expr);
  if (!term) return expr;
  const head = expr.slice(0, -term.length);
  if (term.startsWith('-')) return head + term.slice(1);
  return Number(term) === 0 ? expr : head + '-' + term;
}

// Works like a phone calculator: after + or − it takes that percent of
// what comes before it in the same bracket (50+10% → 50+5,
// 2×(50+10% → 2×(50+5); otherwise it divides the last number or bracketed
// group by 100 (50×10% → 50×0.1, 10% → 0.1, (50+50)% → 1)
function withPercent(expr) {
  const term = lastNumber(expr) || lastGroup(expr);
  if (!term) return expr;
  const head = expr.slice(0, -term.length);
  let value = evalExpression(term) / 100;
  if (head.endsWith('+') || head.endsWith('−')) {
    const base = evalExpression(openGroup(head.slice(0, -1)));
    if (base === null) return expr;
    value *= base;
  }
  return Number.isFinite(value) ? head + formatNum(value) : expr;
}

if (typeof module !== 'undefined') {
  module.exports = {
    EGYPTIAN_GLYPHS, formatCount,
    toEgyptian, toFraction, unitFractions, describeHieroglyph, readGlyphs,
    formatNum, evalExpression,
    withDigit, withBackspace, withOp, withDecimal, withPercent, withSign,
    withOpenParen, withCloseParen, withClosedParens,
  };
}
