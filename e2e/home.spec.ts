import { expect } from '@playwright/test';
import { contrastRatio } from './support/contrast';
import {
  LAYOUTS,
  THEMES,
  cell,
  cellNames,
  expectDirection,
  focusedName,
  measure,
  openBoard,
  readGlass,
  resolveColours,
  type ScreenLayout,
} from './support/boards';
import { test } from './support/firebase';

const HOME_CELLS = ['My boards', 'Needs', 'Quick phrases', 'Keyboards'];

test('E1: home holds four cells in two groups and an empty third group', async ({ page }) => {
  await openBoard(page, 'home');
  // The third group holds Music, Photos and Video. The web app hides Music while Spotify is not
  // connected and has no source for Photos and Video, so the group is drawn empty in its place.
  await expect(page.locator('main .group')).toHaveCount(3);
  await expect(page.locator('main .group[data-empty]')).toHaveCount(1);
  await expect(page.locator('main .group').nth(2)).toHaveAttribute('data-empty', '');
  expect(await cellNames(page)).toEqual(HOME_CELLS);
  for (const name of ['Devices', 'Messaging', 'Music', 'Photos', 'Video', 'Games', 'Back']) {
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
});

/**
 * Checks that the four home cells have the same size, that each of the first two groups is
 * filled by its two cells, and that the third group, whose media cells are hidden, is empty.
 */
function expectEqualCells(layout: ScreenLayout): void {
  const boxes = layout.groups.flatMap((group) => group.cells.map((item) => item.box));
  expect(layout.groups.map((group) => group.cells.length)).toEqual([2, 2, 0]);
  for (const box of boxes) {
    expect(Math.abs(box.width - boxes[0].width)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.height - boxes[0].height)).toBeLessThanOrEqual(2);
  }
}

test('E2: with nothing stored home is two columns of two equal cells and an empty third column', async ({
  page,
}) => {
  await openBoard(page, 'home');
  const layout = await measure(page);
  const [first, second] = layout.groups;
  expectDirection(layout, 'columns');
  expect(first.box.right).toBeLessThan(second.box.left);
  expect(Math.abs(first.box.width - second.box.width)).toBeLessThanOrEqual(2);
  expectEqualCells(layout);
});

test('E3: with rows stored home is two rows of two equal cells and an empty third row', async ({
  page,
}) => {
  await openBoard(page, 'home', { layout: 'rows' });
  const layout = await measure(page);
  const [first, second] = layout.groups;
  expectDirection(layout, 'rows');
  expect(first.box.bottom).toBeLessThan(second.box.top);
  expect(Math.abs(first.box.height - second.box.height)).toBeLessThanOrEqual(2);
  expectEqualCells(layout);
});

test('E4: Tab reaches the four cells in order and never a caregiver control', async ({ page }) => {
  for (const layout of LAYOUTS) {
    // In `scan` mode Tab stops on a group first. In `touch` mode it goes from cell to cell.
    await openBoard(page, 'home', {
      selectionMode: 'touch',
      ...(layout === 'rows' && { layout }),
    });
    for (const name of HOME_CELLS) {
      await page.keyboard.press('Tab');
      expect(await focusedName(page), layout).toBe(name);
    }
    await page.keyboard.press('Tab');
    expect(['Settings', 'Sign out'], layout).not.toContain(await focusedName(page));
  }
});

test('E5: each home label keeps 4.5:1 against its glass fill in every theme', async ({ page }) => {
  for (const theme of THEMES) {
    await openBoard(page, 'home', { theme });
    for (const name of HOME_CELLS) {
      const { ratio } = await readGlass(cell(page, name));
      expect(ratio, `${theme} ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('E6: the Colours theme gives the home cells their hues', async ({ page }) => {
  await openBoard(page, 'home', { theme: 'colours' });
  const expected: Record<string, string> = {
    'My boards': 'oklch(0.42 0.115 250)',
    Needs: 'oklch(0.42 0.115 20)',
    'Quick phrases': 'oklch(0.42 0.115 190)',
    Keyboards: 'oklch(0.40 0.19 285)',
  };
  for (const [name, value] of Object.entries(expected)) {
    const [actual, wanted] = await resolveColours(cell(page, name), 'var(--bg)', value);
    expect(actual, name).toBe(wanted);
  }
});

test('E7: the focused cell has an ink outline at least 4px wide', async ({ page }) => {
  // In `scan` mode Tab stops on a group first. In `touch` mode it goes to the first cell.
  // Case K8 of feature 4 checks the outline of the highlight in `scan` mode.
  await openBoard(page, 'home', { selectionMode: 'touch' });
  await page.keyboard.press('Tab');
  const focused = cell(page, 'My boards');
  await expect(focused).toBeFocused();
  const [, ink] = await resolveColours(focused, 'var(--ink)', 'var(--ink)');
  // The outline colour fades in, so the test waits for it to settle.
  await expect
    .poll(() => focused.evaluate((button) => getComputedStyle(button).outlineColor))
    .toBe(ink);
  const outline = await focused.evaluate((button) => {
    const style = getComputedStyle(button);
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle };
  });
  expect(outline.style).toBe('solid');
  expect(outline.width).toBeGreaterThanOrEqual(4);
  expect(await contrastRatio(page, 'body', 'var(--ink)', 'var(--canvas)')).toBeGreaterThanOrEqual(
    3,
  );
});

test('E8: Keyboards opens the list of keyboards with no console error', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await openBoard(page, 'home');
  await cell(page, 'Keyboards').click();
  await expect(page).toHaveURL(/\/board\/keyboards$/);
  await expect(page.locator('h1')).toHaveText('Keyboards');
  expect(errors).toEqual([]);
});
