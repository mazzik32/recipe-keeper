# Adaptive recipe book — implementation plan

## First release
- Shared, escaped HTML renderer used by the web app and legacy Edge Function.
- Self-hosted, pinned Paged.js runtime and fonts; no external CDN required.
- A4 / Letter, optional mirrored binding margins, selectable recipe order and photographs.
- Measure actual content after fonts/images load. Use two columns only if the opening recipe fits; otherwise use a linear continuation layout with ingredients in compact columns.
- Compare layout variants per recipe (main photo size, spacing) and use the most generous one with the fewest pages.
- Keep ordinary steps, headings and figures together. Allow oversized text blocks to split; never shrink body text to force a fit.
- Group ingredients by a repeated purpose note ("für den Teig"), print common fractions, and drop the unit "piece" where the ingredient can be counted. Only the book changes, never the stored recipe.
- The book language sets headings, category names and number format. It follows the app language until the user chooses.
- Place the main photo beside the title and process images to the right of their step text. Panoramas keep the full width. Put secondary photographs side by side in a captioned gallery after the method. Preserve complete images by default.
- Paginated preview, real contents page references, running titles and page numbers; print only when ready.
- Fixtures and browser/PDF checks covering long text, image counts, absent/broken images, long headings, German and multipage contents.

## Later editorial enhancements
- Per-image focal-point crop editing and photo roles for handwritten originals.
- Explicit art-directed facing-page spreads and per-recipe template overrides.
- Hosted PDF rendering for identical downloads across browsers, with print-shop-specific bleed/color requirements handled separately.

The first release uses browser Save as PDF and does not promise print-shop-ready PDF/X output. Preview and print use the same paginated DOM. Existing stored recipe content is not rewritten.

## Implemented

The web book page queries the signed-in user's recipes directly under existing RLS, fetching the library in pages and selected recipe details in batches of 50. It no longer depends on an Edge Function deployment to preview a book. The legacy `generate-pdf` endpoint uses the same dependency-free renderer for older clients.

- `supabase/functions/_shared/recipe-book.ts`: shared document markup and print styles.
- `public/recipe-book/runtime.js`: font/image readiness, measured template selection, oversized-paragraph handling, pagination and final contents references.
- `src/components/recipe-book/BookPreview.tsx`: isolated preview, progress, image warnings and explicit printing.
- `scripts/prepare-recipe-book.mjs`: copies pinned Paged.js and font assets (including licenses) from installed packages. Runs automatically before `npm run dev` and `npm run build`.

Photo choice is **book-wide**, defaults to all photos and requires no per-recipe editing. Secondary photos remain in an automatically paginated gallery. The main photo falls back to the first available image. Images preserve their complete aspect ratio, rather than cropping automatically.

## Verification

Run `npm run test:book`. Browser tests use Chrome by default; set `BOOK_TEST_CHROME=chromium` with an installed Playwright Chromium browser in CI. Tests verify actual rendered text bounds, contents references, photo inclusion, missing images, large collections, very long paragraphs and iframe behavior under the app CSP. They write example screenshots and a PDF into `test-results/`.

`npx tsc --noEmit` and `npm run build` check application integration. The existing app uses Google Fonts at build time, so the production build needs network access; the book's own fonts are self-hosted.

Print preview has been verified in Chrome. Browser/printer settings can still affect the final output: choose the matching paper size, 100% scaling and disable browser headers/footers. Duplex is a margin setting; the printer's double-sided/long-edge setting must also be selected.
