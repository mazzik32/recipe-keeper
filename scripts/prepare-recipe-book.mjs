import { copyFile, mkdir } from 'node:fs/promises';
const destination = new URL('../public/recipe-book/', import.meta.url);
await mkdir(destination, { recursive: true });
const files = [
  ['pagedjs/dist/paged.polyfill.js', 'paged.polyfill.js'],
  ['pagedjs/LICENSE.md', 'PAGED-LICENSE.md'],
  ['@fontsource/libre-baskerville/files/libre-baskerville-latin-400-normal.woff2', 'libre-baskerville-latin-400-normal.woff2'],
  ['@fontsource/inter/files/inter-latin-400-normal.woff2', 'inter-latin-400-normal.woff2'],
  ['@fontsource/inter/files/inter-latin-600-normal.woff2', 'inter-latin-600-normal.woff2'],
  ['@fontsource/libre-baskerville/LICENSE', 'LIBRE-BASKERVILLE-LICENSE'],
  ['@fontsource/inter/LICENSE', 'INTER-LICENSE'],
];
for (const [source, target] of files) {
  await copyFile(new URL(`../node_modules/${source}`, import.meta.url), new URL(target, destination));
}
