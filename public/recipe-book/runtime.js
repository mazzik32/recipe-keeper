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
        img.dataset.ratio = String(img.naturalWidth / img.naturalHeight);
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
    const contentWidth = Number(document.body.dataset.contentWidth);
    const ratioOf = figure => Number(figure.querySelector('img')?.dataset.ratio) || 1.5;
    // Give each figure the exact size of its complete photo (mm), so no empty frame remains.
    const sizeFigure = (figure, maxWidth, maxHeight) => {
      const ratio = ratioOf(figure);
      figure.style.width = `${Math.min(maxWidth, maxHeight * ratio).toFixed(2)}mm`;
      const img = figure.querySelector('img');
      if (img) img.style.aspectRatio = String(ratio);
    };
    // Try the photo beside title and text, beside the text only, and across the page, in
    // several sizes. Keep the version with the smallest page area not covered by the photo:
    // there the photo is about as high as the text next to it. Panoramas stay wide.
    const placeHero = (sample, small) => {
      const opening = sample.querySelector('.opening');
      opening.classList.remove('side', 'under');
      const hero = opening.querySelector('.hero');
      if (!hero) return;
      const placements = [['', contentWidth, small ? 40 : 58]];
      if (ratioOf(hero) <= 2.2) placements.unshift(
        ...(small ? [48] : [60, 68, 76, 84, 92]).map(width => ['side', width, small ? 48 : 72]),
        ...(small ? [64] : [76, 84, 92]).map(width => ['under', width, small ? 42 : 62]));
      const place = ([name, width, height]) => {
        opening.classList.remove('side', 'under');
        if (name) opening.classList.add(name);
        sizeFigure(hero, width, height);
        const photo = hero.getBoundingClientRect();
        return opening.getBoundingClientRect().height * opening.offsetWidth - photo.width * photo.height;
      };
      const areas = placements.map(place);
      place(placements[areas.indexOf(Math.min(...areas))]);
    };
    // Keep each ingredient group in one column, unless that wastes much height or the list
    // does not fit on the opening page.
    const placeGroups = (sample, limit) => {
      const groups = sample.querySelector('.ingredient-groups');
      if (!groups) return;
      const height = whole => { groups.classList.toggle('whole-groups', whole); return groups.getBoundingClientRect().height; };
      if (height(true) > height(false) * 1.3) return;
      height(true);
      if (groups.getBoundingClientRect().bottom - sample.getBoundingClientRect().top > limit) height(false);
    };
    // Fill the page width with rows of complete photos of equal height.
    const arrangeGallery = gallery => {
      const gap = 6;
      let maxHeight = 62;
      let row = [];
      const flush = height => {
        const element = document.createElement('div');
        element.className = 'gallery-row';
        row[0].before(element);
        for (const figure of row) sizeFigure(figure, contentWidth, height);
        element.append(...row);
        row = [];
      };
      for (const figure of Array.from(gallery.querySelectorAll('.gallery-photo'))) {
        row.push(figure);
        const height = (contentWidth - gap * (row.length - 1)) / row.reduce((sum, item) => sum + ratioOf(item), 0);
        if (height > maxHeight) continue;
        flush(height);
        // A shorter last row keeps the same photo height as the row above.
        maxHeight = height;
      }
      if (row.length) flush(maxHeight);
    };
    for (const recipe of source.querySelectorAll('.recipe')) {
      const sample = recipe.cloneNode(true);
      measure.replaceChildren(sample);
      const gallery = sample.querySelector('.gallery');
      if (gallery) arrangeGallery(gallery);
      // Leave headroom for subpixel differences in the paged renderer.
      const limit = pageHeight - 24;
      const arrange = ({ layout, smallHero, tight }) => {
        sample.className = `recipe ${layout}${tight ? ' tight' : ''}`;
        const [width, height] = layout === 'compact' ? [36, 34] : tight ? [40, 34] : [46, 40];
        for (const photo of sample.querySelectorAll('.process-photo')) sizeFigure(photo, width, height);
        placeHero(sample, smallHero);
        placeGroups(sample, limit);
      };
      // Estimate the page count by moving each unbreakable block that would cross a page end.
      const countPages = () => {
        const top = sample.getBoundingClientRect().top;
        // The two-column layout is only meant for recipes that fit on one page.
        const body = sample.querySelector('.notes') || sample.querySelector('.recipe-body');
        if (sample.classList.contains('compact') && body.getBoundingClientRect().bottom - top > limit) return Infinity;
        let pages = 1, pageTop = top;
        for (const block of sample.querySelectorAll('.opening, .ingredients, .step, .notes, .gallery-row')) {
          const box = block.getBoundingClientRect();
          if (box.bottom - pageTop <= limit) continue;
          const heading = block.previousElementSibling;
          pages++;
          pageTop = block.matches('.ingredients') || box.height > limit * 0.7 ? pageTop + limit
            : heading?.tagName === 'H3' ? heading.getBoundingClientRect().top : box.top;
          while (box.bottom - pageTop > limit) { pages++; pageTop += limit; }
        }
        return pages;
      };
      // Most generous variant first; a denser one is used only when it saves a page.
      let chosen = null;
      for (const variant of [
        { layout: 'compact' }, { layout: 'compact', smallHero: true },
        { layout: 'flowing' }, { layout: 'flowing', smallHero: true },
        { layout: 'compact', smallHero: true, tight: true },
        { layout: 'flowing', tight: true }, { layout: 'flowing', smallHero: true, tight: true },
      ]) {
        arrange(variant);
        const pages = countPages();
        if (!chosen || pages < chosen.pages) chosen = { variant, pages };
        if (pages === 1) break;
      }
      arrange(chosen.variant);
      // Keep normal blocks together, but let genuinely oversized content continue.
      for (const block of sample.querySelectorAll('.step, .opening, .recipe-heading, .notes, .ingredients li, figure')) {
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
      const available = document.documentElement.clientWidth;
      const scale = Math.min(1, Math.max(0.2, (available - 24) / pageWidth));
      output.removeAttribute('style');
      if (scale === 1) return;
      // Shrink the finished pages like a picture. CSS zoom would lay the text out again with
      // rounded line heights, which can push the last lines of a full page out of view.
      const height = output.offsetHeight;
      output.style.width = `${pageWidth}px`;
      output.style.transformOrigin = '0 0';
      output.style.transform = `scale(${scale})`;
      output.style.marginLeft = `${(available - pageWidth * scale) / 2}px`;
      output.style.height = `${height * scale}px`;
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
