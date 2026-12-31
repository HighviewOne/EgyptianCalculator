/* ── State ── */
let expression = '';
let justCalculated = false;
let justPercent = false;   // a percent is complete: 10% then 5 means 0.1×5, not 0.15

const exprEl   = document.getElementById('expression');
const resultEl = document.getElementById('result');
const hierEl   = document.getElementById('hieroglyph-num');
const noteEl   = document.getElementById('hieroglyph-note');
const infoEl   = document.getElementById('glyph-info');
const spokenEl = document.getElementById('spoken-glyphs');
const displayEl = document.getElementById('display');

const fractionToggle = document.getElementById('fraction-toggle');

// Unit-fraction mode, remembered per browser when storage is available
let showFractions = false;
try { showFractions = localStorage.getItem('unitFractions') === 'on'; } catch {}
showFractionMode();

function showFractionMode() {
  fractionToggle.setAttribute('aria-pressed', showFractions);
  document.getElementById('fraction-help').hidden = !showFractions;
}

// "Tap a sign" hint, shown under an answer until a sign has been explained once
let hintNeeded = true;
try { hintNeeded = localStorage.getItem('signHint') !== 'seen'; } catch {}

function hintSeen() {
  if (!hintNeeded) return;
  hintNeeded = false;
  displayEl.classList.remove('hinting');
  try { localStorage.setItem('signHint', 'seen'); } catch {}
}

let hieroglyphValue = null;

function showHieroglyph(n) {
  hieroglyphValue = n;
  const { glyphs, note } = n === null
    ? { glyphs: '', note: '' }
    : describeHieroglyph(n, { fractions: showFractions });
  renderGlyphs(glyphs);
  noteEl.textContent = note;
  // The hint borrows the note's line, so only when there's no note
  displayEl.classList.toggle('hinting', Boolean(hintNeeded && glyphs && !note));
}

// Has screen readers read the glyph line out: on "=" and when the fraction
// mode changes, but not on every key, which would talk over the typing
function speakGlyphs() {
  spokenEl.textContent = hierEl.getAttribute('aria-label') || '';
}

/* ── Glyph explanations ── */
let activeGlyph = null;

// One span per labelled piece; the line becomes a single Tab stop whose
// spoken name reads the whole number out
function renderGlyphs(glyphs) {
  const { parts, reading } = readGlyphs(glyphs);
  hierEl.replaceChildren(...parts.map(({ text, label }) => {
    if (!label) return document.createTextNode(text);
    const span = document.createElement('span');
    span.className = 'glyph';
    span.textContent = text;
    span.dataset.label = label;
    return span;
  }));
  if (reading) {
    hierEl.tabIndex = 0;
    hierEl.setAttribute('role', 'img');
    hierEl.setAttribute('aria-label', reading);
  } else {
    hierEl.removeAttribute('tabindex');
    hierEl.removeAttribute('role');
    hierEl.removeAttribute('aria-label');
  }
  // Keep a keyboard user's reading up to date as they type
  explain(reading && hierEl.matches(':focus-visible') ? reading : '');
}

// Shows text in place of the note, highlighting the glyph it describes
function explain(text, glyph = null) {
  activeGlyph?.classList.remove('active');
  activeGlyph = glyph;
  glyph?.classList.add('active');
  infoEl.textContent = text;
  displayEl.classList.toggle('explaining', Boolean(text));
}

function explainGlyph(glyph) {
  hintSeen();
  explain(`${glyph.textContent} ${glyph.dataset.label}`, glyph);
}

// Mouse: follow the pointer. Touch: a tap shows the label until the next
// tap elsewhere (touch pointers "leave" as soon as the finger lifts).
hierEl.addEventListener('pointerover', e => {
  const glyph = e.target.closest('.glyph');
  if (glyph && e.pointerType === 'mouse') explainGlyph(glyph);
});
hierEl.addEventListener('pointerleave', e => {
  if (e.pointerType === 'mouse') explain('');
});
hierEl.addEventListener('click', e => {
  const glyph = e.target.closest('.glyph');
  if (glyph) explainGlyph(glyph);
});
document.addEventListener('click', e => {
  if (!hierEl.contains(e.target)) explain('');
});
// Keyboard focus shows the whole reading (a mouse click focuses too, but
// isn't :focus-visible)
hierEl.addEventListener('focus', () => {
  if (hierEl.matches(':focus-visible')) explain(hierEl.getAttribute('aria-label') || '');
});
hierEl.addEventListener('blur', () => explain(''));

// Long expressions wrap after an operator rather than in the middle of a number
function showExpression(text) {
  exprEl.replaceChildren(...text.split(/(?<=[+\-−×÷])/).flatMap((piece, i) =>
    i ? [document.createElement('wbr'), piece] : [piece]));
}

function updateDisplay() {
  showExpression(expression || '0');
  justPercent = false;
  spokenEl.textContent = '';

  // Live preview while typing, with any open brackets closed
  const preview = evalExpression(withClosedParens(expression));
  if (preview !== null && !Number.isFinite(preview)) {
    // Perhaps only halfway through typing 5÷0.5, so say nothing until "="
    resultEl.textContent = '';
    showHieroglyph(null);
  } else if (preview !== null && expression !== formatNum(preview)) {
    resultEl.textContent = '= ' + formatNum(preview);
    showHieroglyph(preview);
  } else {
    resultEl.textContent = '';
    const solo = parseFloat(expression);
    showHieroglyph(Number.isFinite(solo) ? solo : null);
  }
}

/* ── Input handlers ── */
// Before a new number: replace a finished answer, or multiply a finished percent
function startNumber() {
  if (justCalculated) expression = '';
  else if (justPercent) expression += '×';
  justCalculated = false;
}

function appendNum(digit) {
  startNumber();
  expression = withDigit(expression, digit);
  updateDisplay();
}

function appendOp(op) {
  justCalculated = false;
  expression = withOp(expression, op);
  updateDisplay();
}

function appendDecimal() {
  startNumber();
  expression = withDecimal(expression);
  updateDisplay();
}

function clearAll() {
  expression = '';
  justCalculated = false;
  updateDisplay();
}

function appendOpenParen() {
  if (justCalculated) { expression = ''; justCalculated = false; }
  expression = withOpenParen(expression);
  updateDisplay();
}

function appendCloseParen() {
  justCalculated = false;
  expression = withCloseParen(expression);
  updateDisplay();
}

function backspace() {
  expression = withBackspace(expression);
  justCalculated = false;
  updateDisplay();
}

function toggleSign() {
  if (!expression) return;
  const wasPercent = justPercent;
  expression = withSign(expression);
  updateDisplay();
  justPercent = wasPercent;
}

function percent() {
  const before = expression;
  expression = withPercent(expression);
  justCalculated = false;
  updateDisplay();
  justPercent = expression !== before;
}

function calculate() {
  if (!expression) return;
  const result = evalExpression(withClosedParens(expression));
  if (result === null) return;

  // Dividing by zero, or a number too large to hold: say so, then start fresh
  if (!Number.isFinite(result)) {
    expression = '';
    resultEl.textContent = '';
    exprEl.textContent = formatNum(result);
    showHieroglyph(null);
    justCalculated = true;
    return;
  }

  const formatted = formatNum(result);
  expression = formatted;
  resultEl.textContent = '';
  exprEl.textContent = formatted;
  showHieroglyph(result);
  speakGlyphs();
  justCalculated = true;

  // Gold flash on equals; removing the class and forcing a reflow restarts
  // the animation when = is pressed again before it finishes
  exprEl.classList.remove('flash');
  void exprEl.offsetWidth;
  exprEl.classList.add('flash');
}

exprEl.addEventListener('animationend', () => exprEl.classList.remove('flash'));

function toggleFractions() {
  showFractions = !showFractions;
  showFractionMode();
  try { localStorage.setItem('unitFractions', showFractions ? 'on' : 'off'); } catch {}
  showHieroglyph(hieroglyphValue);
  speakGlyphs();
}

/* ── Buttons ── */
const ACTIONS = {
  clear: clearAll,
  sign: toggleSign,
  percent,
  decimal: appendDecimal,
  equals: calculate,
  open: appendOpenParen,
  close: appendCloseParen,
  backspace,
  fractions: toggleFractions,
};

document.querySelector('.calculator').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const { digit, op, action } = button.dataset;
  if (digit) appendNum(digit);
  else if (op) appendOp(op);
  else if (action) ACTIONS[action]();
});

/* ── Keyboard support ── */
// Whether the focused button was reached with Tab, so Enter should press it.
// After a click, or once the user goes on typing, Enter means "=" instead.
let tabbing = false;
document.addEventListener('pointerdown', () => { tabbing = false; });

document.addEventListener('keydown', e => {
  // Leave browser shortcuts (Ctrl +/- zoom, etc.) alone
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Tab') tabbing = true;
  if (e.key === 'Enter' && tabbing && e.target.closest?.('.calculator button')) return;
  if (e.key >= '0' && e.key <= '9') appendNum(e.key);
  else if (e.key === '.') appendDecimal();
  else if (e.key === '+') appendOp('+');
  else if (e.key === '-') appendOp('−');
  else if (e.key === '*') appendOp('×');
  else if (e.key === '/') appendOp('÷');
  else if (e.key === 'Enter' || e.key === '=') calculate();
  else if (e.key === 'Backspace') backspace();
  else if (e.key === '(') appendOpenParen();
  else if (e.key === ')') appendCloseParen();
  else if (e.key === 'Escape' || e.key === 'Delete' || e.key === 'c' || e.key === 'C') clearAll();
  else if (e.key === '%') percent();
  else if (e.key === 'f' || e.key === 'F') toggleFractions();
  else return;
  tabbing = false;
  // Handled: stop Enter from also clicking the last-focused button,
  // and '/' from opening Firefox quick find
  e.preventDefault();
});

/* ── Legend ── */
// Smallest first, from the same table the answers are built with
document.getElementById('legend').append(...[...EGYPTIAN_GLYPHS].reverse().map(({ value, glyph, name }) => {
  const item = document.createElement('li');
  const sign = document.createElement('span');
  sign.className = 'legend-sign';
  sign.setAttribute('aria-hidden', 'true');
  sign.textContent = glyph;
  const spoken = document.createElement('span');
  spoken.className = 'visually-hidden';
  spoken.textContent = `${name}: `;
  item.append(sign, spoken, formatCount(value));
  return item;
}));

/* ── Starfield ── */
(function buildStars() {
  const container = document.getElementById('stars');
  for (let i = 0; i < 120; i++) {
    const star = document.createElement('div');
    star.className = 'star';
    const size = Math.random() * 2.5 + 0.5;
    star.style.cssText = [
      `width:${size}px`, `height:${size}px`,
      `left:${Math.random() * 100}%`, `top:${Math.random() * 100}%`,
      `--dur:${(Math.random() * 4 + 2).toFixed(1)}s`,
      `--delay:-${(Math.random() * 6).toFixed(1)}s`,
    ].join(';');
    container.appendChild(star);
  }
})();

/* ── Initial render ── */
updateDisplay();

/* ── Offline copy ── */
// Service workers need http(s); opened from disk, the page works without one
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
