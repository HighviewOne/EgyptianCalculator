// Drives the real page in a browser: npm run test:browser
const { test, expect } = require('@playwright/test');

let pageErrors;

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto('/');
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const display = page => page.locator('#expression');
const preview = page => page.locator('#result');
const glyphs = page => page.locator('#hieroglyph-num');
const note = page => page.locator('#hieroglyph-note');

async function press(page, ...names) {
  for (const name of names) {
    await page.getByRole('button', { name, exact: true }).click();
  }
}

test('buttons calculate and show the answer in hieroglyphs', async ({ page }) => {
  await press(page, '1', '2', 'Add', '3');
  await expect(preview(page)).toHaveText('= 15');
  await press(page, 'Equals');
  await expect(display(page)).toHaveText('15');
  await expect(glyphs(page)).toHaveText('𓎆𓏺𓏺𓏺𓏺𓏺');
  await expect(note(page)).toHaveText('');
});

test('every function button works', async ({ page }) => {
  await press(page, '5', '0', 'Add', '1', '0', 'Percent');
  await expect(display(page)).toHaveText('50+5');
  await press(page, 'Equals', 'Toggle sign');
  await expect(display(page)).toHaveText('-55');
  await expect(note(page)).toHaveText('negative');
  await press(page, 'All clear', 'Decimal point', '5', 'Multiply', '4', 'Subtract', '1', 'Divide', '2', 'Equals');
  await expect(display(page)).toHaveText('1.5');
});

test('bracket and backspace buttons', async ({ page }) => {
  await press(page, 'Open bracket', '2', 'Add', '3');
  // An open bracket is closed for the preview
  await expect(display(page)).toHaveText('(2+3');
  await expect(preview(page)).toHaveText('= 5');
  await press(page, 'Close bracket', '4');
  await expect(display(page)).toHaveText('(2+3)×4');
  await press(page, 'Backspace');
  await expect(display(page)).toHaveText('(2+3)×');
  await press(page, 'Open bracket', '1', 'Add', '1', 'Equals');
  await expect(display(page)).toHaveText('10');
});

test('brackets from the keyboard', async ({ page }) => {
  await page.keyboard.type('2(3+4');
  await expect(display(page)).toHaveText('2×(3+4');
  await page.keyboard.press('Enter');
  await expect(display(page)).toHaveText('14');
});

test('keyboard input, including negative operands', async ({ page }) => {
  await page.keyboard.type('5*-3');
  await page.keyboard.press('Enter');
  await expect(display(page)).toHaveText('-15');
  await expect(note(page)).toHaveText('negative');
  await page.keyboard.type('+20/4=');
  await expect(display(page)).toHaveText('-10');
  await page.keyboard.press('Backspace');
  await expect(display(page)).toHaveText('-1');
});

test('Backspace clears a result like 1e+21 instead of turning it into 100', async ({ page }) => {
  await page.keyboard.type('1000000000000*1000000000=');
  await expect(display(page)).toHaveText('1e+21');
  await page.keyboard.press('Backspace');
  await expect(display(page)).toHaveText('0');
});

test('a whole answer shows no rounding note in either mode', async ({ page }) => {
  await page.keyboard.type('4.35*100=');
  await expect(display(page)).toHaveText('435');
  await expect(note(page)).toHaveText('');
  await page.keyboard.press('f');
  await expect(glyphs(page)).toHaveText('𓍢𓍢𓍢𓍢𓎆𓎆𓎆𓏺𓏺𓏺𓏺𓏺');
  await expect(note(page)).toHaveText('');
});

test('sign toggle keeps the rest of the sum and never gets stuck', async ({ page }) => {
  await press(page, '1', '0', 'Add', '5', 'Toggle sign');
  await expect(display(page)).toHaveText('10+-5');
  await expect(preview(page)).toHaveText('= 5');
  await press(page, 'All clear', '1', 'Divide', '0', 'Toggle sign');
  await expect(display(page)).toHaveText('1÷0');
  // A finished answer stays finished: the next digit starts a new number
  await press(page, 'All clear', '5', 'Equals', 'Toggle sign');
  await expect(display(page)).toHaveText('-5');
  await press(page, '3');
  await expect(display(page)).toHaveText('3');
});

test('a number after a percent multiplies', async ({ page }) => {
  await page.keyboard.type('10%5');
  await expect(display(page)).toHaveText('0.1×5');
  await page.keyboard.press('Escape');
  await page.keyboard.type('10%.5');
  await expect(display(page)).toHaveText('0.1×0.5');
  await page.keyboard.press('Escape');
  await page.keyboard.type('10%=7');
  await expect(display(page)).toHaveText('7');
});

test('Enter presses a button reached with Tab, but means = once typing resumes', async ({ page }) => {
  const toggle = page.getByRole('button', { name: 'Unit fractions' });
  await page.keyboard.type('5+3');
  await page.keyboard.press('Tab');
  await toggle.focus();   // Tab order varies between engines, so land on it directly
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(display(page)).toHaveText('5+3');
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect(display(page)).toHaveText('36');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('answers and fraction mode are read out, typing is not', async ({ page }) => {
  const spoken = page.locator('#spoken-glyphs');
  await page.keyboard.type('1/2');
  await expect(spoken).toHaveText('');
  await page.keyboard.press('f');
  await expect(spoken).toHaveText('1/2');
  await page.keyboard.type('+11.5=');
  await expect(spoken).toHaveText('1 × hobble (10), 2 × stroke (1)');
  await page.keyboard.type('7');
  await expect(spoken).toHaveText('');
  await expect(page.getByRole('main')).toHaveCount(1);
});

test('Escape, Delete and C all clear', async ({ page }) => {
  for (const key of ['Escape', 'Delete', 'c', 'C']) {
    await page.keyboard.type('42');
    await page.keyboard.press(key);
    await expect(display(page), key).toHaveText('0');
  }
});

test('Enter calculates instead of re-clicking the last button', async ({ page }) => {
  // The focused "1" button must not be clicked again, which would start a new number
  await press(page, '7', 'Add', '1');
  await page.keyboard.press('Enter');
  await expect(display(page)).toHaveText('8');
});

test('dividing by zero says so and starts fresh', async ({ page }) => {
  await page.keyboard.type('5/0');
  await expect(preview(page)).toHaveText('');   // could still become 5÷0.5
  await expect(glyphs(page)).toHaveText('');
  await page.keyboard.press('Enter');
  await expect(display(page)).toHaveText("Can't divide by zero");
  await page.keyboard.type('2');
  await expect(display(page)).toHaveText('2');
});

test('unit-fraction toggle uses the 2/3 sign and is remembered', async ({ page }) => {
  const toggle = page.getByRole('button', { name: 'Unit fractions' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type('1+5/6');
  await expect(note(page)).toHaveText('≈ rounded');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(glyphs(page)).toHaveText('𓏺 𓂌 𓂋𓏺𓏺𓏺𓏺𓏺𓏺');
  await expect(note(page)).toHaveText('1 + 2/3 + 1/6');

  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('f');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('hovering or tapping a glyph shows what it is worth', async ({ page }) => {
  const info = page.locator('#glyph-info');
  await page.keyboard.type('1204');
  await expect(note(page)).toBeVisible();
  const signs = glyphs(page).locator('.glyph');
  await expect(signs).toHaveCount(7);

  await signs.first().hover();
  await expect(info).toHaveText('𓆼 lotus flower · 1,000');
  await expect(note(page)).toBeHidden();
  await expect(signs.first()).toHaveClass(/active/);

  await signs.nth(1).click();
  await expect(info).toHaveText('𓍢 coiled rope · 100');

  // Clicking elsewhere, or moving the mouse away, puts the note back
  await page.locator('.temple-header').click();
  await expect(info).toHaveText('');
  await expect(note(page)).toBeVisible();
});

test('the tap hint shows until a sign has been explained, then stays away', async ({ page }) => {
  const hint = page.locator('.sign-hint');
  await expect(hint).toBeHidden();
  await page.keyboard.type('12');
  await expect(hint).toBeVisible();
  await page.keyboard.type('.5');        // the "rounded" note needs the line
  await expect(hint).toBeHidden();
  await expect(note(page)).toHaveText('≈ rounded');
  await page.keyboard.press('Escape');
  await page.keyboard.type('12');
  await glyphs(page).locator('.glyph').first().click();
  await expect(page.locator('#glyph-info')).toHaveText('𓎆 hobble · 10');
  await page.reload();
  await page.keyboard.type('12');
  await expect(glyphs(page)).toHaveText('𓎆𓏺𓏺');
  await expect(hint).toBeHidden();
});

test('the legend lists every sign with its value, smallest first', async ({ page }) => {
  const items = page.getByRole('region', { name: 'What the signs are worth' }).getByRole('listitem');
  await expect(items).toHaveText(['𓏺stroke: 1', '𓎆hobble: 10', '𓍢coiled rope: 100', '𓆼lotus flower: 1,000',
    '𓂭pointing finger: 10,000', '𓆐tadpole: 100,000', '𓁨astonished man: 1,000,000']);
});

test('unit fractions are suggested for small answers and explained when on', async ({ page }) => {
  const help = page.locator('#fraction-help');
  await page.keyboard.type('2/7');
  await expect(note(page)).toHaveText('less than 1 — try Unit fractions');
  await expect(help).toBeHidden();
  await page.getByRole('button', { name: 'Unit fractions' }).click();
  await expect(help).toBeVisible();
  await expect(note(page)).toHaveText('1/4 + 1/28');
  await page.reload();
  await expect(help).toBeVisible();
});

test('fractions are explained as a whole', async ({ page }) => {
  await page.getByRole('button', { name: 'Unit fractions' }).click();
  await page.keyboard.type('1+5/6');
  const signs = glyphs(page).locator('.glyph');
  await signs.nth(1).click();
  await expect(page.locator('#glyph-info')).toHaveText('𓂌 2/3');
  await signs.nth(2).click();
  await expect(page.locator('#glyph-info')).toHaveText('𓂋𓏺𓏺𓏺𓏺𓏺𓏺 1/6');
});

test('the glyph line has a spoken reading and shows it on keyboard focus', async ({ page }) => {
  const line = page.getByRole('img', { name: '1 × lotus flower (1,000), 2 × coiled rope (100), 4 × stroke (1)' });
  await page.keyboard.type('1204');
  await expect(line).toBeVisible();
  await line.focus();
  await expect(page.locator('#glyph-info')).toHaveText(
    '1 × lotus flower (1,000), 2 × coiled rope (100), 4 × stroke (1)');
  // With no glyphs the line drops out of the Tab order
  await page.keyboard.press('Escape');
  await expect(glyphs(page)).not.toHaveAttribute('tabindex');
  await expect(glyphs(page)).not.toHaveAttribute('role');
});

test('hieroglyphs render in the hieroglyph web font', async ({ page }) => {
  // The font only downloads if the page's CSS actually uses it for glyphs
  await page.keyboard.type('12');
  await expect.poll(() => page.evaluate(() => [...document.fonts]
    .filter(f => f.family.includes('Egyptian Hieroglyphs'))
    .map(f => f.status))).toContain('loaded');
});

test('every button has an accessible name', async ({ page }) => {
  // The names a screen reader announces, so decorative glyphs must not leak in
  const expected = [
    'Unit fractions', 'Open bracket', 'Close bracket', 'Backspace',
    'All clear', 'Toggle sign', 'Percent', 'Divide',
    '7', '8', '9', 'Multiply', '4', '5', '6', 'Subtract',
    '1', '2', '3', 'Add', '0', 'Decimal point', 'Equals',
  ];
  const buttons = page.getByRole('button');
  await expect(buttons).toHaveCount(expected.length);
  for (const [i, name] of expected.entries()) {
    await expect(buttons.nth(i)).toHaveAccessibleName(name);
  }
});

for (const width of [320, 375, 1280]) {
  test(`fits a ${width}px-wide screen without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
    for (const selector of ['.left-pillar', '.calculator', '.right-pillar']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.x, selector).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    }
  });
}

// Real browser windows, toolbars subtracted: Galaxy A15 in Chrome, iPhone 13 in Safari
for (const [width, height] of [[384, 699], [390, 664]]) {
  test(`display and keys fit a ${width}×${height} phone window without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.type('(1200+34)*2');
    await expect(preview(page)).toHaveText('= 2468');
    const equals = await page.getByRole('button', { name: 'Equals' }).boundingBox();
    expect(equals.y + equals.height).toBeLessThanOrEqual(height);
  });
}

test('the largest number shows every glyph, wrapping instead of clipping', async ({ page }) => {
  await page.keyboard.type('9999999');
  await expect(glyphs(page).locator('.glyph')).toHaveCount(63);
  const fits = await glyphs(page).evaluate(el => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
});

test('a long expression wraps after an operator, not inside a number', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.type('(1234+5678)*(91011-1213)/1415');
  await expect(display(page)).toHaveText('(1234+5678)×(91011−1213)÷1415');
  // Each line of the display starts with a whole number or bracket, never mid-number
  const lineStarts = await display(page).evaluate(el => {
    const range = document.createRange(), starts = [];
    let lastTop = -1;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode());) {
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const top = Math.round(range.getBoundingClientRect().top);
        if (top > lastTop + 2) { starts.push(node.data.slice(0, i).slice(-1) || node.previousSibling?.nodeName || ''); lastTop = top; }
      }
    }
    return starts;
  });
  expect(lineStarts.length).toBeGreaterThan(1);
  for (const before of lineStarts.slice(1)) expect(before).toBe('WBR');
});
