import { test, expect, type Page } from '@playwright/test';
import { generateRecipeBookHTML } from '../../src/lib/recipe-book/document';
import { formatAmount, groupIngredients } from '../../supabase/functions/_shared/recipe-book';
import type { BookRecipe, BookOptions } from '../../src/types/RecipeBook.types';

const photo = 'http://127.0.0.1:4178/assets/hero-image.jpeg';
const short: BookRecipe = {
  id: 'short', title: 'Grandma’s Sunday pancakes', source: 'Grandma Ingrid', description: 'A slow Sunday breakfast, best shared around the kitchen table.',
  servings: 4, prep_time_minutes: 10, cook_time_minutes: 15,
  ingredients: [{ name: 'plain flour', quantity: 200, unit: 'g', order_index: 0 }, { name: 'milk', quantity: 300, unit: 'ml', order_index: 1 }, { name: 'eggs', quantity: 2, order_index: 2 }],
  steps: [{ step_number: 1, instruction: 'Whisk the ingredients until smooth. Let the batter rest for ten minutes.' }, { step_number: 2, instruction: 'Heat a little butter in a pan. Cook each pancake until golden on both sides.' }],
  notes: 'Serve with berry jam. This is the recipe we made every Sunday at the summer house.',
};
const long: BookRecipe = {
  ...short, id: 'long', title: 'Slow Sunday bread with seeds and a long overnight rise',
  images: [{ image_url: photo, is_primary: true, caption: 'A family favourite.' }, ...Array.from({ length: 3 }, (_, i) => ({ image_url: photo, is_primary: false, caption: `Memory ${i + 1}` }))],
  ingredients: Array.from({ length: 26 }, (_, i) => ({ name: `Ingredient ${i + 1}`, quantity: i + 1, unit: 'g', order_index: i })),
  steps: Array.from({ length: 14 }, (_, i) => ({ step_number: i + 1, instruction: `Method marker ${i + 1}. ` + 'Fold the dough gently and allow it to rest in a warm place until it has doubled in size. '.repeat(3), image_url: i === 3 ? photo : null })),
};
async function preview(page: Page, recipes: BookRecipe[], options: BookOptions = {}) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/fixture', route => route.fulfill({ contentType: 'text/html', body: generateRecipeBookHTML(recipes, options) }));
  await page.goto('/fixture');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60000 });
  expect(errors).toEqual([]);
}
async function assertContained(page: Page) {
  const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('.pagedjs_page')).flatMap((page, pageIndex) => {
    const content = page.querySelector('.pagedjs_page_content')!.getBoundingClientRect();
    // Paged.js fragments block boxes using columns: their union can be wider than
    // the page even when every rendered line is inside it. Check actual text/image rects.
    const nodes: { rect: DOMRect; label: string }[] = [];
    const walker = document.createTreeWalker(page.querySelector('.pagedjs_page_content')!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) nodes.push({ rect, label: walker.currentNode.textContent.slice(0, 45) });
    }
    for (const img of page.querySelectorAll('img')) nodes.push({ rect: img.getBoundingClientRect(), label: 'image' });
    return nodes.filter(({ rect: box }) => box.width && box.height && (box.right > content.right + 2 || box.left < content.left - 2 || box.bottom > content.bottom + 2))
      .map(({ label }) => `${pageIndex + 1}: ${label}`);
  }));
  expect(overflow).toEqual([]);
}

test('short recipes fit, photos are optional, and contents points to actual pages', async ({ page }, info) => {
  await preview(page, [short, {
    ...short, id: 'photo', title: 'Grandma’s apple tart',
    description: 'A crisp pastry shell, soft apples and a little cinnamon. A favourite for Sunday lunch.',
    prep_time_minutes: 25, cook_time_minutes: 40,
    ingredients: [
      { name: 'plain flour', quantity: 250, unit: 'g', order_index: 0 },
      { name: 'cold butter', quantity: 125, unit: 'g', order_index: 1 },
      { name: 'sugar', quantity: 60, unit: 'g', order_index: 2 },
      { name: 'egg', quantity: 1, order_index: 3 },
      { name: 'apples', quantity: 4, order_index: 4 },
    ],
    steps: [
      { step_number: 1, instruction: 'Rub the butter into the flour. Stir in half the sugar and the egg to form a dough. Chill for 30 minutes.' },
      { step_number: 2, instruction: 'Roll out the pastry and line a tart tin. Arrange thinly sliced apples over the base. Sprinkle with the remaining sugar and a pinch of cinnamon.' },
      { step_number: 3, instruction: 'Bake at 180°C for about 40 minutes, until the pastry is golden and the apples are tender. Serve warm.' },
    ],
    notes: 'Best shared at the kitchen table with a spoonful of whipped cream.',
    images: [{ image_url: photo, is_primary: false }],
  }]);
  await expect(page.locator('.pagedjs_page')).toHaveCount(4);
  await expect(page.locator('.recipe.compact')).toHaveCount(2);
  const destinations = await page.locator('.recipe-heading').evaluateAll(elements => elements.map(el => el.closest('.pagedjs_page')?.getAttribute('data-page-number')));
  expect(destinations).toEqual(['3', '4']);
  await expect(page.locator('.toc-page-number')).toHaveText(['3', '4']);
  await assertContained(page);
  await page.locator('.pagedjs_page').nth(3).screenshot({ path: info.outputPath('short-photo.png') });
  await page.pdf({ path: info.outputPath('sample-book.pdf'), preferCSSPageSize: true, printBackground: true });
});

test('long recipes retain every step and photo across clean continuation pages', async ({ page }, info) => {
  await preview(page, [long, short], { duplex: true });
  expect(await page.locator('.pagedjs_page').count()).toBeGreaterThan(5);
  expect(await page.locator('.recipe.flowing').count()).toBeGreaterThan(1);
  const rendered = await page.locator('#book-output').innerText();
  for (let i = 1; i <= 14; i++) expect(rendered).toContain(`Method marker ${i}.`);
  await expect(page.locator('#book-output img')).toHaveCount(5);
  await assertContained(page);
  await page.locator('.pagedjs_page').nth(2).screenshot({ path: info.outputPath('long-opening.png') });
  await page.locator('.pagedjs_page').nth(3).screenshot({ path: info.outputPath('long-continuation.png') });
});

test('photos sit beside the text and extra photos share a row', async ({ page }, info) => {
  const steps = short.steps!.concat(short.steps!).map((step, i) => ({ ...step, step_number: i + 1, image_url: photo }));
  await preview(page, [{ ...short, steps, images: [0, 1, 2].map(i => ({ image_url: photo, is_primary: i === 0 })) }]);
  // Four illustrated steps and two extra photos used to need four pages.
  expect(await page.locator('.pagedjs_page:has(.recipe)').count()).toBeLessThanOrEqual(2);
  const layout = await page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const steps = Array.from(document.querySelectorAll('#book-output .step')).map(step => ({ photo: box(step.querySelector('img')!), text: box(step.querySelector('.step-number')!), step: box(step) }));
    const hero = box(document.querySelector('#book-output .hero img')!), title = box(document.querySelector('#book-output .recipe-heading h2')!);
    return {
      stepPhotosRight: steps.every(({ photo, text }) => photo.left > text.right && photo.top < text.bottom),
      stepPhotosInside: steps.every(({ photo, step }) => photo.bottom <= step.bottom + 1),
      heroRight: hero.left >= title.right && hero.top < title.bottom,
      galleryTops: Array.from(document.querySelectorAll('#book-output .gallery-photo img')).map(img => Math.round(box(img).top)),
      bodySize: getComputedStyle(document.querySelector('#book-output .step-text')!).fontSize,
    };
  });
  expect(layout).toMatchObject({ stepPhotosRight: true, stepPhotosInside: true, heroRight: true });
  expect(layout.galleryTops).toHaveLength(2);
  expect(new Set(layout.galleryTops).size).toBe(1);
  expect(parseFloat(layout.bodySize)).toBeCloseTo(11 * 96 / 72, 1);
  await assertContained(page);
  await page.locator('.pagedjs_page').nth(2).screenshot({ path: info.outputPath('photos-beside-text.png') });
});

const pieIngredients = [
  [375, 'g', 'Mehl', 'für den Teig'], [0.25, 'TL', 'Salz', 'für den Teig'], [1, 'Stück', 'Eigelb', 'für den Teig'],
  [7, 'Stück', 'Boskop Äpfel', 'für die Füllung'], [2, 'EL', 'Butter', 'optional, für die Füllung'], [1, 'Prise', 'Zimt', 'fein gemahlen'],
].map(([quantity, unit, name, notes], order_index) => ({ quantity, unit, name, notes, order_index })) as NonNullable<BookRecipe['ingredients']>;

test('ingredients are grouped by purpose and quantities read naturally', () => {
  const groups = groupIngredients(pieIngredients).map(group => [group.title, ...group.items.map(({ ingredient, note }) => `${ingredient.name}|${note}`)]);
  expect(groups).toEqual([
    ['', 'Zimt|fein gemahlen'],
    ['Für den Teig', 'Mehl|', 'Salz|', 'Eigelb|'],
    ['Für die Füllung', 'Boskop Äpfel|', 'Butter|optional'],
  ]);
  // A repeated preparation note, or a purpose used only once, does not become a heading.
  const plain = ['fein gehackt', 'fein gehackt', 'für die Form'].map((notes, order_index) => ({ name: `Zutat ${order_index}`, notes, order_index }));
  expect(groupIngredients(plain)).toEqual([{ title: '', items: plain.map(ingredient => ({ ingredient, note: ingredient.notes })) }]);

  const amount = (quantity: number | null, unit: string | null, name = 'Salz', locale: 'de' | 'en' = 'de') => formatAmount({ quantity, unit, name }, locale);
  expect([amount(0.25, 'TL'), amount(1.5, 'dl'), amount(0.333, 'cup'), amount(2, null), amount(null, 'Prise'), amount(0, 'g')]).toEqual(['¼ TL', '1½ dl', '⅓ cup', '2', 'Prise', '0 g']);
  expect([amount(2.5, 'g'), amount(2.5, 'g', 'salt', 'en'), amount(0.2, 'l')]).toEqual(['2,5 g', '2.5 g', '0,2 l']);
  expect([amount(1, 'Stück', 'Eigelb'), amount(3, 'pieces', 'apples', 'en'), amount(1, 'Stück', 'Ingwer')]).toEqual(['1', '3', '1 Stück']);
});

test('the book language sets the headings, and one time value joins the source', async ({ page }) => {
  await preview(page, [{ ...short, title: 'Apfelkuchen', source: 'Betty Bossi', servings: null, prep_time_minutes: null, cook_time_minutes: 35, ingredients: pieIngredients }, short], { locale: 'de' });
  const first = page.locator('#book-output [data-recipe="0"]');
  await expect(first.locator('.source')).toHaveText('Von Betty Bossi · Kochzeit 35 min');
  await expect(first.locator('.meta')).toHaveCount(0);
  await expect(first.locator('h4')).toHaveText(['Für den Teig', 'Für die Füllung']);
  await expect(first.locator('.ingredients')).not.toContainText('für den Teig');
  await expect(page.locator('#book-output [data-recipe="1"] .meta')).toHaveCount(1);
  await expect(first.locator('.method h3')).toHaveText('Zubereitung');
  await assertContained(page);
});

test('long ingredient groups split across pages without losing an ingredient, also in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const ingredients = Array.from({ length: 64 }, (_, i) => ({ name: `Zutat${i + 1}x`, quantity: i + 1, unit: 'g', order_index: i, notes: `für ${['den Teig', 'die Füllung', 'den Guss'][Math.floor(i / 22)]}` }));
  await preview(page, [{ ...short, ingredients }], { locale: 'de' });
  const text = await page.locator('#book-output .ingredients').allInnerTexts();
  for (let i = 1; i <= 64; i++) expect(text.join(' ')).toContain(`Zutat${i}x`);
  await assertContained(page);
  // The shrunken preview ends with its last page and does not scroll sideways.
  const scroll = await page.evaluate(() => ({ sideways: document.documentElement.scrollWidth - innerWidth, below: document.documentElement.scrollHeight - scrollY - Array.from(document.querySelectorAll('.pagedjs_page')).pop()!.getBoundingClientRect().bottom }));
  expect(scroll.sideways).toBeLessThanOrEqual(2);
  expect(scroll.below).toBeLessThan(40);
  // Printing ignores the preview size: full-size pages, one sheet each.
  const pages = await page.locator('.pagedjs_page').count();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(pages);
  await page.emulateMedia({ media: 'print' });
  expect(await page.locator('.pagedjs_page').first().evaluate(element => Math.round(element.getBoundingClientRect().width))).toBe(794);
});

test('a step longer than a page continues without losing text', async ({ page }) => {
  const instruction = Array.from({ length: 80 }, (_, i) => `Paragraph ${i}: Fold the dough gently and leave it to rest for twenty minutes.`).join('\n\n');
  await preview(page, [{ ...short, steps: [{ step_number: 1, instruction }] }], { paperSize: 'Letter', locale: 'de' });
  expect(await page.locator('.pagedjs_page').count()).toBeGreaterThan(3);
  const text = (await page.locator('#book-output').innerText()).replace(/\s+/g, ' ');
  for (let i = 0; i < 80; i++) expect(text).toContain(`Paragraph ${i}:`);
  await assertContained(page);
});

test('book-wide photo settings and missing images work without per-recipe edits', async ({ page }) => {
  expect(generateRecipeBookHTML([long], { photos: 'none' })).not.toContain('<img');
  expect(generateRecipeBookHTML([long], { photos: 'hero' }).match(/<img/g)).toHaveLength(1);
  await preview(page, [{ ...short, images: [{ image_url: 'http://127.0.0.1:4178/missing.jpg', is_primary: false }] }]);
  await expect(page.locator('.missing-image')).toHaveCount(1);
  await assertContained(page);
});

test('large collections paginate contents and escape recipe content', async ({ page }) => {
  const recipes = Array.from({ length: 45 }, (_, i) => ({ ...short, id: String(i), title: `Rezept ${i + 1}: Äpfel, Öl & süße Erinnerungen` }));
  recipes[0].notes = '<script>window.injected = true</script>';
  await preview(page, recipes, { locale: 'de', paperSize: 'Letter' });
  expect(await page.locator('.pagedjs_contents_page').count()).toBeGreaterThan(1);
  expect(await page.evaluate(() => Reflect.get(window, 'injected'))).toBeUndefined();
  await expect(page.locator('.recipe-heading')).toHaveCount(45);
  await assertContained(page);
});

test('sandboxed mobile preview loads under the app CSP and prints only on request', async ({ page }) => {
  const html = generateRecipeBookHTML([short, long]);
  await page.route('**/host', route => route.fulfill({
    contentType: 'text/html',
    headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; frame-src 'self'" },
    body: '<html><body><iframe id="preview" sandbox="allow-scripts allow-same-origin allow-modals" style="width:350px;height:800px"></iframe></body></html>',
  }));
  await page.goto('/host');
  await page.evaluate(html => {
    window.addEventListener('message', event => {
      if (event.source === document.querySelector('iframe')?.contentWindow && event.data.state === 'ready') document.body.dataset.ready = 'true';
    });
    document.querySelector('iframe')!.srcdoc = html;
  }, html);
  const frame = page.frameLocator('#preview');
  await expect(frame.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60000 });
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  const child = page.frames()[1];
  await child.evaluate(() => { window.print = () => { document.body.dataset.printed = 'true'; }; });
  await expect(frame.locator('body')).not.toHaveAttribute('data-printed');
  await page.evaluate(() => document.querySelector('iframe')!.contentWindow!.postMessage({ type: 'recipe-book-print' }, location.origin));
  await expect(frame.locator('body')).toHaveAttribute('data-printed', 'true');
  const viewportFits = await child.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  expect(viewportFits).toBe(true);
});

test('a single unbroken paragraph and very long titles cannot overflow', async ({ page }, info) => {
  await preview(page, [{ ...short, title: 'A very special family recipe '.repeat(12), steps: [{ step_number: 1, instruction: 'Fold the dough and allow it to rest until it has doubled in size. '.repeat(150), image_url: photo }] }]);
  await page.locator('.pagedjs_page').nth(4).screenshot({ path: info.outputPath('oversized-paragraph.png') });
  await assertContained(page);
  const rendered = await page.locator('#book-output').innerText();
  expect(rendered.match(/Fold the dough/g)).toHaveLength(150);
});
