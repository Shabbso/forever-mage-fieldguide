(() => {
  const chapters = [...document.querySelectorAll('.chapter')];
  const chapterLinks = [...document.querySelectorAll('nav a')];
  const chapterSelect = document.querySelector('#chapter-select');
  const tasks = [...document.querySelectorAll('[data-task]')];
  const journalKey = 'shab-so-mage-guide-v1';
  const progress = document.querySelector('progress');
  let storageAvailable = true;

  function readJournal() {
    try {
      const saved = JSON.parse(localStorage.getItem(journalKey) || '[]');
      return new Set(Array.isArray(saved) ? saved : []);
    } catch {
      storageAvailable = false;
      return new Set();
    }
  }

  function updateProgress() {
    const complete = tasks.filter(task => task.checked).length;
    progress.max = tasks.length;
    progress.value = complete;
    progress.setAttribute('aria-label', 'Journal goals completed');
    document.querySelector('#progress-text').textContent =
      complete + ' of ' + tasks.length + ' complete' + (storageAvailable ? '' : ' · this session only');
  }

  function restore() {
    const complete = readJournal();
    for (const task of tasks) task.checked = complete.has(task.dataset.task);
    updateProgress();
  }

  function showChapter(moveFocus = false) {
    const active = chapters.find(chapter => '#' + chapter.id === location.hash) || chapters[0];
    for (const chapter of chapters) chapter.hidden = chapter !== active;
    for (const link of chapterLinks) {
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    chapterSelect.value = active.id;
    document.title = active.querySelector('h2').textContent + ' · Shab So’s field guide';
    if (location.hash === '#sync-panel') {
      const panel = document.querySelector('#sync-panel');
      panel.open = true;
      if (moveFocus) panel.querySelector('summary').focus({preventScroll:true});
      requestAnimationFrame(() => panel.scrollIntoView({block:'start'}));
    } else if (moveFocus) {
      active.querySelector('h2').focus({preventScroll:true});
      active.scrollIntoView({block:'start'});
    }
  }

  function updateHit() {
    const target = Number(document.querySelector('#target').value);
    const precision = Number(document.querySelector('#precision').value) * 2;
    const gearInput = document.querySelector('#hit');
    const gear = gearInput.valueAsNumber;
    const output = document.querySelector('#hit-result');
    if (!Number.isFinite(gear) || !gearInput.validity.valid) {
      output.textContent = 'Enter gear hit between 0 and 100 percent.';
      return;
    }
    const total = Math.round((gear + precision) * 10) / 10;
    const gap = Math.round((target - total) * 10) / 10;
    output.textContent = gap > 0
      ? total + '% total · ' + gap + '% more hit to reach the ' + target + '% cap.'
      : total + '% total · cap reached' + (gap < 0 ? ' (' + -gap + '% above).' : '.');
  }

  document.addEventListener('change', event => {
    if (!event.target.matches('[data-task]')) return;
    const saved = readJournal();
    const task = event.target;
    if (task.checked) saved.add(task.dataset.task);
    else saved.delete(task.dataset.task);
    try {
      localStorage.setItem(journalKey, JSON.stringify([...saved]));
    } catch {
      storageAvailable = false;
    }
    updateProgress();
  });
  window.addEventListener('storage', event => {
    if (event.key === journalKey || event.key === null) restore();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#reading') showChapter(true);
  });
  chapterSelect.addEventListener('change', () => { location.hash = chapterSelect.value; });
  function updatePurchase() {
    const [price, marks, battleground] = document.querySelector('#purchase-item').value.split(',');
    const honorInput = document.querySelector('#honor');
    const marksInput = document.querySelector('#marks');
    const output = document.querySelector('#purchase-result');
    const needsMarks = Number(marks) > 0;
    document.querySelector('#marks-label').hidden = !needsMarks;
    document.querySelector('#marks-label span').textContent = battleground + ' marks in hand';
    const amounts = needsMarks ? [honorInput, marksInput] : [honorInput];
    if (amounts.some(input => !input.validity.valid || !Number.isFinite(input.valueAsNumber))) {
      output.textContent = 'Enter a whole number of zero or greater for each currency.';
      return;
    }
    const honorLeft = Math.max(0, Number(price) - honorInput.valueAsNumber);
    const marksLeft = needsMarks ? Math.max(0, Number(marks) - marksInput.valueAsNumber) : 0;
    const remaining = [];
    if (honorLeft) remaining.push(honorLeft.toLocaleString() + ' Honor');
    if (marksLeft) remaining.push(marksLeft + ' ' + battleground + ' marks');
    output.textContent = remaining.length ? 'Still needed: ' + remaining.join(' and ') + '.' : 'Currency target reached.';
    if (!needsMarks) output.textContent += ' Also requires Rank 2 and the vendor’s coin charge.';
  }

  document.querySelector('#purchase').addEventListener('input', updatePurchase);
  document.querySelector('#gear .calc').addEventListener('input', updateHit);
  updatePurchase();
  showChapter();
  restore();
  updateHit();
})();

// Wowhead handles touch previews for items. Some entity types, including
// quests and NPCs, only open a new page in its touch widget.
(() => {
  const dialog = document.querySelector('#record-preview');
  const description = document.querySelector('#record-description');
  let request;
  dialog.addEventListener('close', () => request?.abort());

  document.addEventListener('click', async event => {
    const link = event.target.closest('a.entity:not(.item)');
    if (!link || !matchMedia('(hover: none)').matches || !dialog.showModal || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const record = new URL(link.href).pathname.match(/^\/forever\/(quest|npc|currency|spell)=(\d+)$/);
    if (!record) return;
    document.querySelector('#record-name').textContent = link.textContent;
    document.querySelector('#record-source').href = link.href;
    description.textContent = 'Loading the Forever record…';
    request?.abort();
    const controller = new AbortController();
    request = controller;
    dialog.showModal();
    try {
      const response = await fetch('https://nether.wowhead.com/forever/tooltip/' + record[1] + '/' + record[2], {signal: controller.signal});
      if (!response.ok) throw new Error('Tooltip unavailable');
      const data = await response.json();
      if (!data.tooltip) throw new Error('Tooltip unavailable');
      const inert = document.createElement('template');
      inert.innerHTML = data.tooltip;
      for (const separator of inert.content.querySelectorAll('br')) separator.replaceWith('\n');
      for (const block of inert.content.querySelectorAll('td,th,div')) block.append('\n');
      const lines = inert.content.textContent.trim().split(/\n+/).map(line => line.trim()).filter(line => line && line !== data.name);
      if (!controller.signal.aborted) description.textContent = lines.join('\n') || data.name;
    } catch {
      if (!controller.signal.aborted) description.textContent = 'The preview could not load. Open the Wowhead page for the full record.';
    }
  }, true);
})();
