import {FONT_FILE, fontFileName, fontFamilyName, validFontFamily, listFonts, uploadFont, deleteFont, getSettings, saveSettings, formatSize} from './client.mjs?v=20261207-1';

// Fonts step: a curated catalog mirrored from crosspoint-fonts into ./fonts/
// (GitHub release assets carry no CORS headers, so the browser can't fetch them
// directly), the reader's text settings, and an optional own-file upload.
const SAMPLE = 'Съешь же ещё этих мягких французских булок, да выпей чаю.';

export function initFontManager({getOrigin, isBusy, setBusy}) {
  const $ = id => document.getElementById(id);
  let catalog = null, catalogError = '', fonts = null, settings = null, fontsError = '';
  let picked = [], job = null, loading = false, familyEdited = false, pendingDelete = '', previewLoaded = false;
  const status = message => { $('font-status').textContent = message; };
  const settingsStatus = message => { $('settings-status').textContent = message; };
  const make = (tag, className, text) => {
    const node = document.createElement(tag); if (className) node.className = className;
    if (text !== undefined) node.textContent = text; return node;
  };
  const button = (text, className, onClick) => { const b = make('button', className, text); b.type = 'button'; b.onclick = onClick; return b; };
  const locked = () => isBusy() || Boolean(job) || loading;
  const catalogNames = () => new Set(catalog?.families.map(f => f.name) || []);

  function sync() {
    const family = $('font-family').value.trim();
    $('font-files').disabled = locked();
    $('font-family').disabled = locked();
    $('font-send').disabled = locked() || !getOrigin() || !fonts || !picked.some(i => i.state !== 'done') || !validFontFamily(family);
    $('font-clear').hidden = !picked.length || Boolean(job);
    $('reading-settings').disabled = locked() || !getOrigin() || !settings;
    for (const node of document.querySelectorAll('#font-catalog button, #font-installed button')) {
      if (!node.dataset.keep) node.disabled = locked() || !getOrigin() || !fonts;
    }
    $('font-family').setAttribute('aria-invalid', String(Boolean(family) && !validFontFamily(family)));
  }

  // --- Catalog -------------------------------------------------------------------
  async function loadCatalog() {
    try {
      const response = await fetch('./fonts/catalog.json', {cache: 'no-cache'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      catalog = await response.json();
      if (!Array.isArray(catalog?.families)) throw new Error('пустой список');
    } catch (error) { catalog = null; catalogError = `Не удалось загрузить подборку шрифтов (${error.message}). Обновите страницу.`; }
    render();
  }
  function loadPreviews() {
    if (previewLoaded || !catalog) return;
    previewLoaded = true;
    const families = catalog.families.map(f => `family=${encodeURIComponent(f.webFamily).replace(/%20/g, '+')}`).join('&');
    const link = Object.assign(document.createElement('link'), {rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${families}&display=swap`});
    document.head.append(link);
  }
  function fontSetting(key) { return settings?.find(s => s.key === key); }
  function currentFamily() {
    const s = fontSetting('fontFamily');
    return s && Array.isArray(s.options) ? s.options[Number(s.value)] : undefined;
  }
  function renderCatalog() {
    const list = $('font-catalog'); list.replaceChildren();
    if (!catalog) { list.append(make('li', 'catalog-message', catalogError || 'Загружаем подборку…')); return; }
    const installed = new Set(fonts?.families.map(f => f.name) || []), active = currentFamily();
    for (const entry of catalog.families) {
      const card = make('li', 'font-card');
      card.style.setProperty('--face', `"${entry.webFamily}", Georgia, serif`);
      const isActive = entry.name === active, isInstalled = installed.has(entry.name);
      card.classList.toggle('active', isActive);
      const sizes = entry.files.map(f => Number(f.name.match(/_(\d+)\.cpfont$/i)?.[1])).filter(Boolean);
      const bytes = entry.files.reduce((n, f) => n + f.size, 0);
      card.append(make('h3', 'font-card-name', entry.title), make('p', 'font-card-sample', SAMPLE),
        make('p', 'font-card-desc', entry.description),
        make('p', 'font-card-meta', `Кегли ${sizes.join(', ')} pt, ${formatSize(bytes)}`));
      const actions = make('div', 'font-card-actions');
      if (job?.name === entry.name) {
        const bar = make('div', 'font-card-progress'); const fill = make('span'); bar.append(fill);
        fill.style.transform = `scaleX(${job.progress})`;
        const stop = button('Остановить', 'text-button', () => { job.controller.abort(); status('Останавливаем…'); });
        stop.dataset.keep = '1';
        actions.append(make('span', 'font-card-state', `Загружаем на читалку: ${Math.floor(job.progress * 100)}%`), bar, stop);
      } else if (isActive) {
        actions.append(make('span', 'font-card-state current', 'Сейчас вы читаете им'));
      } else if (isInstalled) {
        actions.append(button('Читать им', '', () => selectFamily(entry.name, true)),
          button('Удалить', 'text-button', () => askDelete(entry.name)));
      } else {
        actions.append(button('Установить', '', () => install(entry)));
      }
      card.append(actions); list.append(card);
    }
  }
  async function install(entry) {
    const origin = getOrigin();
    if (locked() || !origin || !fonts) return;
    if (fonts.maxFamilies && fonts.families.length >= fonts.maxFamilies) { status('На читалке уже максимум шрифтов. Удалите ненужный.'); return; }
    const controller = new AbortController();
    job = {name: entry.name, progress: 0, controller}; setBusy(true); render();
    const total = entry.files.reduce((n, f) => n + f.size, 0);
    let done = 0, ok = false;
    status(`Устанавливаем ${entry.title}. Не закрывайте страницу и File Transfer на читалке.`);
    try {
      for (const f of entry.files) {
        const response = await fetch(`./fonts/${entry.name}/${f.name}`, {signal: controller.signal});
        if (!response.ok) throw new Error(`Не удалось скачать ${f.name} с сайта (HTTP ${response.status}).`);
        const blob = await response.blob();
        if (blob.size !== f.size) throw new Error(`${f.name} скачался не полностью. Обновите страницу и попробуйте снова.`);
        await uploadFont(origin, entry.name, new File([blob], f.name), controller.signal, value => {
          job.progress = (done + value * f.size) / total; renderCatalog(); sync();
        });
        done += f.size;
      }
      ok = true;
    } catch (error) {
      status(error.name === 'AbortError' ? 'Установка остановлена. Читалка удалит неполный файл сама; часть размеров могла остаться — их можно удалить.'
        : /^HTTP 400/.test(error.message) ? 'Читалка не приняла файл шрифта. Нужна прошивка CrossPoint 2.0 или новее.'
        : error.message);
    } finally {
      job = null; setBusy(false);
      await refresh();
      if (ok && await selectFamily(entry.name, false)) status(`Готово: ${entry.title} теперь шрифт для чтения. Откройте книгу на читалке, чтобы увидеть его.`);
      else if (ok) status(`${entry.title} установлен. Выберите его кнопкой «Читать им».`);
    }
  }

  // --- Own files ------------------------------------------------------------------
  function renderPicked() {
    const list = $('font-picked'); list.replaceChildren();
    for (const item of picked) {
      const row = make('li'); row.dataset.state = item.state;
      const info = make('div', 'file-info');
      const labels = {waiting: `На читалке будет ${item.target}`, sending: `Отправлено ${Math.floor(item.progress * 100)}%`, done: 'На читалке', error: item.error};
      info.append(make('span', 'file-name', item.file.name), make('span', 'file-detail', labels[item.state]));
      const remove = button('×', '', () => { picked = picked.filter(i => i !== item); renderPicked(); sync(); });
      remove.setAttribute('aria-label', `Убрать ${item.file.name}`); remove.disabled = locked();
      row.append(info, make('span', 'file-size', formatSize(item.file.size)), remove); list.append(row);
    }
    if (!familyEdited) {
      const first = picked.map(i => { try { return fontFamilyName(i.file.name); } catch { return ''; } }).find(Boolean);
      $('font-family').value = first || '';
    }
    familyHint();
  }
  function familyHint() {
    const family = $('font-family').value.trim();
    $('font-family-hint').textContent = !family ? 'Латиница, цифры, «-» и «_». Так шрифт будет называться в меню читалки.'
      : !validFontFamily(family) ? 'Только латиница, цифры, «-» и «_», до 31 символа.'
      : fonts?.families.some(f => f.name === family) ? `Шрифт ${family} уже есть, файлы добавятся к нему.`
      : 'Так шрифт будет называться в меню читалки.';
  }
  $('font-files').onchange = event => {
    const rejected = [];
    for (const file of event.target.files) {
      if (!FONT_FILE.test(file.name)) { rejected.push(file.name); continue; }
      let target; try { target = fontFileName(file.name); } catch { rejected.push(file.name); continue; }
      if (!picked.some(i => i.file.name === file.name && i.file.size === file.size)) picked.push({file, target, state: 'waiting', progress: 0, error: ''});
    }
    event.target.value = '';
    if (rejected.length) status(`Пропущено: ${rejected.join(', ')}. Подходят .ttf, .otf и .cpfont.`);
    renderPicked(); sync();
  };
  $('font-family').addEventListener('input', () => { familyEdited = true; familyHint(); sync(); });
  $('font-clear').onclick = () => { picked = []; familyEdited = false; renderPicked(); sync(); };
  $('font-send').onclick = async () => {
    const origin = getOrigin(), family = $('font-family').value.trim();
    if (locked() || !origin || !validFontFamily(family)) return;
    const pending = picked.filter(i => i.state !== 'done');
    const controller = new AbortController();
    job = {name: family, progress: 0, controller}; setBusy(true);
    let done = 0;
    try {
      for (const item of pending) {
        item.error = ''; item.progress = 0;
        if (!fonts.vectorFonts && !/\.cpfont$/i.test(item.file.name)) { item.state = 'error'; item.error = 'Эта читалка принимает только .cpfont.'; renderPicked(); continue; }
        item.state = 'sending'; renderPicked();
        try {
          await uploadFont(origin, family, item.file, controller.signal, v => { item.progress = v; renderPicked(); });
          item.state = 'done'; done++;
        } catch (error) {
          item.state = 'error';
          item.error = /^HTTP 400/.test(error.message) ? 'Читалка не приняла файл: он повреждён или формат не подходит.' : error.message;
          if (!/^HTTP/.test(error.message)) break;
        }
        renderPicked();
      }
    } finally {
      job = null; setBusy(false);
      if (done) {
        await refresh();
        status(await selectFamily(family, false) ? `Готово: ${family} теперь шрифт для чтения.` : `Загружено файлов: ${done}. Выберите шрифт ниже.`);
      } else status(picked.find(i => i.state === 'error')?.error || 'Ничего не загружено.');
      renderPicked(); sync();
    }
  };
  function renderOwn() {
    const list = $('font-installed'); list.replaceChildren();
    const own = (fonts?.families || []).filter(f => !catalogNames().has(f.name)), active = currentFamily();
    $('font-installed-status').textContent = !getOrigin() ? '' : fontsError || (own.length ? '' : 'Других шрифтов нет.');
    for (const family of own) {
      const row = make('li'); const info = make('div', 'file-info');
      info.append(make('span', 'file-name', family.name + (family.name === active ? ' (сейчас)' : '')),
        make('span', 'file-detail', `${family.sizes.length ? `${family.sizes.join(', ')} pt` : 'любой размер'}, ${formatSize(family.files.reduce((n, f) => n + f.size, 0))}`));
      row.append(info);
      if (family.name !== active) row.append(button('Читать им', 'secondary', () => selectFamily(family.name, true)));
      row.append(button('Удалить', 'text-button', () => askDelete(family.name)));
      list.append(row);
    }
  }

  // --- Delete -------------------------------------------------------------------------
  function askDelete(name) {
    if (locked()) return;
    pendingDelete = name;
    $('font-dialog-text').textContent = `Шрифт ${name} будет удалён с карты памяти вместе со всеми размерами. Его всегда можно установить снова.`;
    $('font-dialog').showModal();
  }
  $('font-dialog-cancel').onclick = () => $('font-dialog').close();
  $('font-dialog-form').onsubmit = async event => {
    event.preventDefault(); $('font-dialog').close();
    const origin = getOrigin(), name = pendingDelete;
    if (!origin || !name || locked()) return;
    setBusy(true);
    try { await deleteFont(origin, name); status(`Шрифт ${name} удалён.`); }
    catch (error) { status(`Не удалось удалить ${name}. ${error.message}`); }
    finally { setBusy(false); await refresh(); }
  };

  // --- Reader text settings (from the device's own list) ------------------------------
  async function selectFamily(name, report) {
    const index = fontSetting('fontFamily')?.options?.indexOf(name) ?? -1;
    if (!getOrigin() || index < 0) { if (report) settingsStatus(`Читалка пока не видит ${name}. Попробуйте ещё раз через пару секунд.`); return false; }
    const ok = await applySetting('fontFamily', index, '');
    if (ok && report) status(`${name} теперь шрифт для чтения.`);
    return ok;
  }
  async function applySetting(key, value, message = 'Сохранено на читалке.') {
    if (!getOrigin()) return false;
    setBusy(true);
    let ok = false;
    try {
      const reply = await (await saveSettings(getOrigin(), {[key]: value})).text();
      if (/Applied 0 /.test(reply)) throw new Error('Читалка не приняла это значение.');
      ok = true; if (message) settingsStatus(message);
    } catch (error) { settingsStatus(`Не сохранилось. ${error.message}`); }
    finally { setBusy(false); await refresh({fontsToo: false}); }
    return ok;
  }
  // Only what changes how a page looks; the rest stays in the reader's menu.
  const TEXT_KEYS = ['fontSize', 'lineHeight', 'screenMargin', 'paragraphAlignment', 'hyphenation', 'extraParagraphSpacing', 'paragraphIndentSpaces', 'wordSpacing', 'characterSpacing'];
  function renderSettings() {
    const box = $('reading-fields'); box.replaceChildren();
    const shown = (settings || []).filter(s => TEXT_KEYS.includes(s.key)).sort((a, b) => TEXT_KEYS.indexOf(a.key) - TEXT_KEYS.indexOf(b.key));
    $('reading-settings').hidden = !shown.length;
    for (const s of shown) {
      const id = `rs-${s.key}`, field = make('div', `reading-field reading-${s.type}`);
      if (s.type === 'enum' && Array.isArray(s.options)) {
        const label = make('label', '', s.name || s.key); label.htmlFor = id;
        const select = make('select'); select.id = id;
        s.options.forEach((text, i) => { const o = make('option', '', String(text)); o.value = String(i); select.append(o); });
        select.value = String(Number(s.value) || 0);
        select.onchange = () => applySetting(s.key, Number(select.value), `${s.name}: ${s.options[select.value]}.`);
        field.append(label, select);
      } else if (s.type === 'toggle') {
        const label = make('label', 'reading-switch'); label.htmlFor = id;
        const box2 = make('input'); box2.type = 'checkbox'; box2.id = id; box2.checked = Boolean(Number(s.value));
        box2.onchange = () => applySetting(s.key, box2.checked ? 1 : 0, `${s.name}: ${box2.checked ? 'включено' : 'выключено'}.`);
        label.append(box2, make('span', '', s.name || s.key)); field.append(label);
      } else if (s.type === 'value' && Number.isFinite(Number(s.min)) && Number.isFinite(Number(s.max))) {
        const label = make('label', '', s.name || s.key); label.htmlFor = id;
        const out = make('output', '', String(s.value)); label.append(out);
        const range = make('input'); range.type = 'range'; range.id = id;
        Object.assign(range, {min: s.min, max: s.max, step: s.step || 1, value: s.value});
        range.oninput = () => { out.textContent = range.value; };
        range.onchange = () => applySetting(s.key, Number(range.value), `${s.name}: ${range.value}.`);
        field.append(label, range);
      } else continue;
      box.append(field);
    }
  }

  // --- Loading --------------------------------------------------------------------------
  function render() { renderCatalog(); renderOwn(); renderSettings(); familyHint(); sync(); }
  async function refresh({fontsToo = true} = {}) {
    const origin = getOrigin();
    if (!origin) { reset(); return; }
    loadPreviews();
    loading = true; sync();
    // Listing fonts first makes the firmware rescan, so settings then offer new families.
    if (fontsToo) {
      try { fonts = await listFonts(origin); fontsError = ''; }
      catch (error) {
        fonts = null;
        fontsError = /^HTTP 404/.test(error.message) ? 'Эта прошивка не принимает шрифты по Wi-Fi. Обновите CrossPoint до версии 2.0 или новее.' : `Не удалось получить список шрифтов. ${error.message}`;
        status(fontsError);
      }
    }
    try { settings = await getSettings(origin); }
    catch (error) { settings = null; settingsStatus(`Не удалось прочитать настройки. ${error.message}`); }
    loading = false;
    if (origin !== getOrigin()) return;
    if (fonts) $('font-format-hint').textContent = fonts.vectorFonts
      ? 'Ваша читалка понимает .ttf и .otf напрямую, подойдёт почти любой шрифт с кириллицей. Можно и .cpfont.'
      : 'Эта читалка принимает только .cpfont.';
    render();
  }
  function reset() {
    fonts = null; settings = null; fontsError = ''; loading = false; job = null;
    status(''); settingsStatus(''); render();
  }
  loadCatalog(); renderPicked(); reset();
  return {sync, refresh, reset, isSending: () => Boolean(job)};
}
