/* Runs only inside the isolated book preview; all recipe content is HTML-escaped. */
(async function () {
  const status = document.getElementById('preview-status');
  const source = document.getElementById('source');
  const origin = new URL(document.baseURI).origin;
  const notify = (state, details = {}) => parent.postMessage({ type: 'recipe-book', state, ...details }, origin);
  const deadline = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Resource timeout')), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
  try {
    if (!window.PagedPolyfill) throw new Error('Pagination runtime unavailable');
    await deadline(Promise.all([
      document.fonts.load('11pt BookSans'), document.fonts.load('600 11pt BookSans'), document.fonts.load('27pt BookSerif')
    ]), 15000);
    await document.fonts.ready;
    let missingImages = 0;
    await Promise.all(Array.from(source.querySelectorAll('img'), async img => {
      try {
        await deadline(img.decode(), 15000);
        if (!img.naturalWidth) throw new Error('Empty image');
      } catch {
        missingImages++;
        const placeholder = document.createElement('div');
        placeholder.className = 'missing-image';
        placeholder.textContent = document.body.dataset.missing;
        img.replaceWith(placeholder);
      }
    }));

    // Measure with the actual font metrics, images, paper width and fixed body size.
    const measure = document.createElement('div');
    measure.id = 'measurement';
    document.body.append(measure);
    const pageHeight = Number(document.body.dataset.contentHeight) * 96 / 25.4;
    for (const recipe of source.querySelectorAll('.recipe')) {
      const sample = recipe.cloneNode(true);
      const gallery = sample.querySelector('.gallery');
      gallery?.remove();
      measure.replaceChildren(sample);
      sample.className = 'recipe compact';
      // Leave headroom for subpixel differences in the paged renderer.
      const fits = () => sample.getBoundingClientRect().height < pageHeight - 24;
      if (!fits()) sample.classList.add('small-hero');
      if (!fits()) {
        sample.className = 'recipe flowing';
        const ingredients = sample.querySelector('.ingredients');
        if (ingredients && ingredients.getBoundingClientRect().bottom - sample.getBoundingClientRect().top > pageHeight - 24) sample.classList.add('small-hero');
      }
      if (gallery) sample.append(gallery);
      // Keep normal blocks together, but let genuinely oversized content continue.
      for (const block of sample.querySelectorAll('.step, .recipe-heading, .ingredients li, figure')) {
        if (block.getBoundingClientRect().height > pageHeight * 0.7) block.classList.add('splittable');
      }
      // Paged.js can mis-fragment a single huge paragraph into an off-page column.
      // Split only oversized paragraphs, measuring each piece at its real width.
      // Adjacent pieces have no added spacing; their text remains unchanged.
      for (const paragraph of Array.from(sample.querySelectorAll('p'))) {
        if (paragraph.getBoundingClientRect().height <= pageHeight * 0.65) continue;
        const number = paragraph.querySelector('.step-number');
        let remaining = paragraph.textContent.slice(number?.textContent.length || 0);
        let first = true;
        while (remaining.length) {
          const piece = paragraph.cloneNode(false);
          piece.classList.add('paragraph-piece');
          if (!first) piece.classList.add('paragraph-continuation');
          paragraph.before(piece);
          const setText = text => {
            piece.replaceChildren();
            if (first && number) piece.append(number.cloneNode(true));
            piece.append(document.createTextNode(text));
          };
          let low = 1, high = remaining.length, best = 1;
          while (low <= high) {
            const middle = Math.floor((low + high) / 2);
            setText(remaining.slice(0, middle));
            if (piece.getBoundingClientRect().height <= pageHeight * 0.25) {
              best = middle;
              low = middle + 1;
            } else high = middle - 1;
          }
          if (best < remaining.length) {
            const boundary = remaining.slice(0, best).search(/\s+\S*$/);
            if (boundary > 0) best = boundary + 1;
            // Do not split a UTF-16 surrogate pair in an unusually long word.
            if (best > 1 && /[\uD800-\uDBFF]/.test(remaining[best - 1])) best--;
          }
          setText(remaining.slice(0, best));
          remaining = remaining.slice(best);
          first = false;
        }
        paragraph.remove();
      }
      recipe.className = sample.className;
      recipe.innerHTML = sample.innerHTML;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    measure.remove();
    const content = source.innerHTML;
    source.remove();
    const output = document.createElement('div');
    output.id = 'book-output';
    document.body.append(output);
    // srcdoc has an about: URL. Resolve stylesheet assets against the host document.
    const style = document.getElementById('book-style');
    const stylesheet = { [document.baseURI]: style.textContent };
    style.remove();
    window.PagedPolyfill.on('page', page => notify('progress', { pages: page.position + 1 }));
    const flow = await window.PagedPolyfill.preview(content, [stylesheet], output);
    const pages = Array.from(output.querySelectorAll('.pagedjs_page'));
    // Page-number slots were reserved before layout, so filling them cannot repaginate.
    for (const link of output.querySelectorAll('.toc a')) {
      const target = output.querySelector(link.getAttribute('href'));
      const number = target?.closest('.pagedjs_page')?.dataset.pageNumber;
      if (!number) throw new Error('Missing contents destination');
      link.querySelector('.toc-page-number').textContent = number;
    }
    // Identify continuation pages without inserting anything into the measured content.
    for (const page of pages) {
      const recipe = page.querySelector('.recipe');
      if (recipe && !recipe.querySelector('.recipe-heading')) {
        const runningTitle = page.querySelector('.pagedjs_margin-top-center .pagedjs_margin-content');
        if (runningTitle) {
          const original = output.querySelector(`[data-recipe="${recipe.dataset.recipe}"] h2`);
          runningTitle.textContent = `${original?.textContent || ''} · ${document.body.dataset.continued}`;
          runningTitle.classList.add('continuation-title');
        }
      }
    }
    let lowResolutionImages = 0;
    for (const img of output.querySelectorAll('img')) {
      // object-fit: contain: estimate the actual printed image size, not its frame.
      const box = img.getBoundingClientRect();
      const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
      if (scale > 0 && 96 / scale < 150) lowResolutionImages++;
    }
    const fitPreview = () => {
      const pageWidth = pages[0]?.offsetWidth || 794;
      output.style.zoom = String(Math.min(1, Math.max(0.2, (window.innerWidth - 24) / pageWidth)));
    };
    fitPreview();
    window.addEventListener('resize', fitPreview);
    status.hidden = true;
    document.body.dataset.ready = 'true';
    document.body.dataset.pages = String(flow.total);
    notify('ready', { pages: flow.total, missingImages, lowResolutionImages });
    window.addEventListener('message', event => {
      if (event.source === parent && event.origin === origin && event.data?.type === 'recipe-book-print') window.print();
    });
  } catch (error) {
    console.error('Recipe book preview:', error);
    status.hidden = false;
    status.textContent = document.body.dataset.error;
    document.body.dataset.ready = 'error';
    notify('error');
  }
})();
