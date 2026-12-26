/** Dependency-free HTML renderer shared by Next.js and the legacy Deno endpoint. */
export interface BookRecipe {
  id: string;
  title: string;
  description?: string | null;
  source?: string | null;
  notes?: string | null;
  servings?: number | null;
  prep_time_minutes?: number | null;
  cook_time_minutes?: number | null;
  category?: { name: string } | null;
  ingredients?: { name: string; quantity?: number | null; unit?: string | null; notes?: string | null; order_index: number }[];
  steps?: { step_number: number; instruction: string; timer_minutes?: number | null; image_url?: string | null }[];
  images?: { id?: string; image_url: string; is_primary: boolean; caption?: string | null }[];
}

export interface BookOptions {
  title?: string;
  dedication?: string;
  locale?: "en" | "de";
  paperSize?: "A4" | "Letter";
  duplex?: boolean;
  photos?: "all" | "hero" | "none";
}

export function escapeHTML(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

function imageURL(value: string): string {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? escapeHTML(url.href) : "";
  } catch { return ""; }
}

export function generateRecipeBookHTML(recipes: BookRecipe[], options: BookOptions = {}): string {
  const de = options.locale === "de";
  const t = de ? {
    title: "Familienrezepte", collection: "Rezepte zum Weitergeben", contents: "Inhalt", ingredients: "Zutaten", method: "Zubereitung", notes: "Notizen & Erinnerungen", gallery: "Bilder & Erinnerungen", from: "Von", prep: "Vorbereitung", cook: "Kochzeit", serves: "Portionen", continued: "Fortsetzung", preparing: "Das Buch wird gesetzt …", failed: "Die Vorschau konnte nicht erstellt werden. Bitte erneut versuchen.", missing: "Bild nicht verfügbar", pages: "Seiten", photoWarning: "Bilder fehlen oder haben eine geringe Druckauflösung. Bitte die Vorschau prüfen.", print: "Drucken / Als PDF speichern"
  } : {
    title: "Family Recipes", collection: "Recipes to pass down", contents: "Contents", ingredients: "Ingredients", method: "Method", notes: "Notes & memories", gallery: "Photos & memories", from: "From", prep: "Prep", cook: "Cook", serves: "Serves", continued: "continued", preparing: "Typesetting your book …", failed: "The preview could not be prepared. Please try again.", missing: "Image unavailable", pages: "pages", photoWarning: "Some photos are missing or have low print resolution. Please check the preview.", print: "Print / Save as PDF"
  };
  const paper = options.paperSize === "Letter" ? "Letter" : "A4";
  const width = paper === "Letter" ? 215.9 : 210;
  const height = paper === "Letter" ? 279.4 : 297;
  const contentWidth = width - 38;
  const contentHeight = height - 40;
  const title = options.title?.trim() || t.title;
  const photos = options.photos || "all";
  const figure = (url: string, caption: string | null | undefined, kind: string, alt: string) => {
    const src = imageURL(url);
    return src ? `<figure class="${kind}"><img src="${src}" alt="${escapeHTML(alt)}" loading="eager" decoding="sync">${caption ? `<figcaption>${escapeHTML(caption)}</figcaption>` : ""}</figure>` : "";
  };
  const paragraphs = (value: string, prefix = "") => value.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) => `<p class="step-text">${i === 0 ? prefix : ""}${escapeHTML(paragraph)}</p>`).join("");
  const recipeHTML = recipes.map((recipe, index) => {
    const images = [...(recipe.images || [])];
    const hero = images.find(img => img.is_primary) || images[0];
    const extra = images.filter(img => img !== hero);
    const ingredients = [...(recipe.ingredients || [])].sort((a, b) => a.order_index - b.order_index);
    const steps = [...(recipe.steps || [])].sort((a, b) => a.step_number - b.step_number);
    const meta = [
      recipe.servings != null ? `${t.serves} ${recipe.servings}` : "",
      recipe.prep_time_minutes != null ? `${t.prep} ${recipe.prep_time_minutes} min` : "",
      recipe.cook_time_minutes != null ? `${t.cook} ${recipe.cook_time_minutes} min` : ""
    ].filter(Boolean);
    return `<article class="recipe flowing" data-recipe="${index}">
      <div class="opening"><div class="opening-text">
      <header class="recipe-heading" id="recipe-${index}">
        <p class="eyebrow">${escapeHTML(recipe.category?.name || t.collection)}</p>
        <h2>${escapeHTML(recipe.title)}</h2>
        ${recipe.source ? `<p class="source">${t.from} ${escapeHTML(recipe.source)}</p>` : ""}
      </header>
      ${recipe.description ? `<p class="description">${escapeHTML(recipe.description)}</p>` : ""}
      ${meta.length ? `<p class="meta">${meta.map(escapeHTML).join(" &nbsp; · &nbsp; ")}</p>` : ""}
      </div>${photos !== "none" && hero ? figure(hero.image_url, hero.caption, "hero", recipe.title) : ""}</div>
      <div class="recipe-body">
        ${ingredients.length ? `<section class="ingredients"><h3>${t.ingredients}</h3><ul>${ingredients.map(ing => `<li><span class="amount">${ing.quantity != null ? escapeHTML(new Intl.NumberFormat(de ? "de-DE" : "en-US", { maximumFractionDigits: 3 }).format(ing.quantity)) : ""} ${escapeHTML(ing.unit)}</span> ${escapeHTML(ing.name)}${ing.notes ? `<span class="ingredient-note">${escapeHTML(ing.notes)}</span>` : ""}</li>`).join("")}</ul></section>` : ""}
        <section class="method"><h3>${t.method}</h3>${steps.map(step => `<div class="step${photos === "all" && step.image_url ? " with-photo" : ""}">${photos === "all" && step.image_url ? figure(step.image_url, null, "process-photo", `${recipe.title} — ${step.step_number}`) : ""}${paragraphs(step.instruction, `<span class="step-number">${step.step_number}.</span> `)}${step.timer_minutes ? `<p class="timer">${step.timer_minutes} min</p>` : ""}</div>`).join("")}</section>
      </div>
      ${recipe.notes ? `<section class="notes"><h3>${t.notes}</h3><p>${escapeHTML(recipe.notes)}</p></section>` : ""}
      ${photos === "all" && extra.length ? `<section class="gallery"><h3>${t.gallery}</h3>${extra.map(img => figure(img.image_url, img.caption, "gallery-photo", recipe.title)).join("")}</section>` : ""}
    </article>`;
  }).join("");
  return `<!doctype html><html lang="${de ? "de" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHTML(title)}</title>
<style id="book-style">
@font-face { font-family: BookSerif; src: url('/recipe-book/libre-baskerville-latin-400-normal.woff2') format('woff2'); font-weight: 400; }
@font-face { font-family: BookSans; src: url('/recipe-book/inter-latin-400-normal.woff2') format('woff2'); font-weight: 400; }
@font-face { font-family: BookSans; src: url('/recipe-book/inter-latin-600-normal.woff2') format('woff2'); font-weight: 600; }
@page { size: ${paper}; margin: 20mm 19mm; @bottom-center { content: counter(page); font: 9pt BookSans; color: #77695e; } @top-center { content: string(recipe-title); font: 8pt BookSans; color: #77695e; } }
${options.duplex ? "@page:left { margin-left: 16mm; margin-right: 22mm; } @page:right { margin-left: 22mm; margin-right: 16mm; }" : ""}
@page cover { @top-center { content: none; } @bottom-center { content: none; } }
@page contents { @top-center { content: none; } }
* { box-sizing: border-box; }
body { margin: 0; color: #332c27; font: 11pt/1.55 BookSans, sans-serif; }
h1, h2, h3, p, ul, figure { margin: 0; }
h1, h2, h3 { font-family: BookSerif, Georgia, serif; font-weight: 400; }
h1 { font-size: 36pt; line-height: 1.22; overflow-wrap: anywhere; }
h2 { font-size: 27pt; line-height: 1.25; margin: 3mm 0; string-set: recipe-title content(text); overflow-wrap: anywhere; }
h3 { font-size: 14pt; line-height: 1.4; margin: 0 0 4mm; break-after: avoid; }
p, li, figcaption { overflow-wrap: anywhere; orphans: 3; widows: 3; }
p { white-space: pre-line; }
.cover { page: cover; padding-top: 48mm; text-align: center; }
.cover .eyebrow { margin-bottom: 12mm; }
.cover-rule { width: 24mm; border-top: 1mm solid #d89b7b; margin: 12mm auto; }
.dedication { margin: 15mm auto 0; max-width: 120mm; }
.eyebrow { font: 9pt/1.5 BookSans, sans-serif; text-transform: uppercase; letter-spacing: 1.5pt; color: #966448; }
.toc { page: contents; break-before: page; }
.toc h2 { margin-bottom: 12mm; }
.toc ul { list-style: none; padding: 0; }
.toc li { break-inside: avoid; border-bottom: .2mm dotted #d6c7bb; padding: 3mm 0; }
.toc a { display: block; color: inherit; text-decoration: none; padding-right: 14mm; position: relative; }
.toc-page-number { position: absolute; right: 0; top: 0; font-variant-numeric: tabular-nums; }
.recipe { break-before: page; }
.opening { break-inside: avoid; }
.opening.side { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 9mm; align-items: start; }
.opening.side h2 { font-size: 24pt; }
.opening.side .meta, .opening-text:last-child .meta { margin-bottom: 0; }
.recipe-heading { break-inside: avoid; break-after: avoid; }
.source { color: #896045; font-size: 10pt; }
.description { margin: 4mm 0; color: #66594f; }
.meta { font-size: 9pt; margin: 5mm 0 6mm; padding: 3mm 0; border-top: .2mm solid #d6c7bb; border-bottom: .2mm solid #d6c7bb; break-inside: avoid; }
figure { break-inside: avoid; margin-bottom: 6mm; }
/* runtime.js sets each figure width and image aspect ratio from the real photo. */
img { display: block; width: 100%; object-fit: contain; }
.hero { margin: 0 auto; }
.opening.side .hero { margin: 1.5mm 0 0; }
figcaption { margin-top: 2mm; font-size: 9pt; color: #77695e; }
.recipe-body { margin-top: 7mm; }
.compact .recipe-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.8fr); gap: 9mm; }
.ingredients { margin-bottom: 7mm; }
.ingredients ul { list-style: none; padding: 0; }
.ingredients li { padding: 1.5mm 0; border-bottom: .2mm solid #e9dfd6; break-inside: avoid; }
.flowing .ingredients ul { columns: 2; column-gap: 9mm; }
.amount { font-weight: 600; }
.ingredient-note { display: block; color: #77695e; font-size: 9pt; }
.step { break-inside: avoid; margin-bottom: 5mm; }
.paragraph-piece { break-inside: avoid; }
.paragraph-continuation { margin-top: 0 !important; }
.step-text + .step-text { margin-top: 3mm; }
.step-number { color: #966448; font-weight: 600; margin-right: 1mm; }
.timer { font-size: 9pt; color: #77695e; margin-top: 1.5mm; }
.step.with-photo { display: flow-root; }
.process-photo { float: right; margin: 1mm 0 2mm 7mm; }
.notes { margin-top: 7mm; padding-top: 5mm; border-top: .3mm solid #d89b7b; break-inside: avoid; }
.notes p { color: #66594f; }
.gallery { margin-top: 9mm; }
.gallery-row { display: flex; gap: 6mm; align-items: flex-start; break-inside: avoid; margin-bottom: 6mm; }
.gallery-photo { flex: none; margin: 0; }
/* Closer spacing, used only when it saves a page. The text size never changes. */
.tight h3 { margin-bottom: 2.5mm; }
.tight .meta { margin-top: 3mm; padding: 2mm 0; }
.tight .recipe-body { margin-top: 5mm; }
.tight .ingredients { margin-bottom: 5mm; }
.tight .ingredients li { padding: .8mm 0; }
.tight .step { margin-bottom: 3.5mm; }
.tight .notes { margin-top: 5mm; padding-top: 3.5mm; }
.tight .gallery { margin-top: 6mm; }
.splittable { break-inside: auto !important; }
.pagedjs_margin-top-center .pagedjs_margin-content { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.continuation-title::after { content: none !important; }
.missing-image { min-height: 15mm; padding: 4mm; background: #f4eee8; color: #77695e; font-size: 9pt; }
#source { width: ${contentWidth}mm; }
#measurement { position: absolute; left: -100000px; top: 0; width: ${contentWidth}mm; visibility: hidden; }
#preview-status { font: 14px/1.5 sans-serif; padding: 20px; text-align: center; }
@media screen {
 body { background: #e9e5df; }
 #source { position: absolute; left: -100000px; }
 .pagedjs_pages { padding: 20px 0; }
 .pagedjs_page { background: white; margin: 0 auto 20px; box-shadow: 0 2px 12px #0002; }
}
@media print {
 body { background: white; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
 #book-output { zoom: 1 !important; }
 #source, #preview-status, #measurement { display: none !important; }
 .pagedjs_pages { padding: 0 !important; }
 .pagedjs_page { margin: 0 !important; box-shadow: none !important; }
}
</style>
<script>window.PagedConfig = { auto: false };</script>
<script defer src="/recipe-book/paged.polyfill.js"></script>
<script defer src="/recipe-book/runtime.js"></script>
</head><body data-content-height="${contentHeight}" data-content-width="${contentWidth}" data-continued="${t.continued}" data-error="${t.failed}" data-missing="${t.missing}" data-photo-warning="${t.photoWarning}">
<div id="preview-status" role="status">${t.preparing}</div>
<main id="source"><section class="cover"><p class="eyebrow">${t.collection}</p><h1>${escapeHTML(title)}</h1><div class="cover-rule"></div><p>${recipes.length} ${de ? "Familienrezepte" : "family recipes"}</p>${options.dedication ? `<p class="dedication">${escapeHTML(options.dedication)}</p>` : ""}</section>
<nav class="toc"><h2>${t.contents}</h2><ul>${recipes.map((recipe, index) => `<li><a href="#recipe-${index}">${escapeHTML(recipe.title)}<span class="toc-page-number"></span></a></li>`).join("")}</ul></nav>${recipeHTML}</main></body></html>`;
}
