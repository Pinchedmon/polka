import {FONT_FILE, fontFileName, fontFamilyName, validFontFamily, listFonts, uploadFont, deleteFont, getSettings, saveSettings, formatSize} from './client.mjs?v=20261207-1';

// Fonts panel: upload .ttf/.otf/.cpfont, manage installed families, and edit the
// reader's text settings (the same /api/settings entries as Settings → Reader).
export function initFontManager({getOrigin, isBusy, setBusy}) {
  const $ = id => document.getElementById(id);
  let picked = [], fonts = null, settings = null, fontsError = '', settingsError = '';
  let sending = false, loading = false, controller, previewId = 0, familyEdited = false, pendingDelete = '';
  const status = message => { $('font-status').textContent = message; };
  const settingsStatus = message => { $('settings-status').textContent = message; };
  const make = (tag, className, text) => {
    const node = document.createElement(tag); if (className) node.className = className;
    if (text !== undefined) node.textContent = text; return node;
  };
  const locked = () => isBusy() || sending || loading;
  const isVector = file => !/\.cpfont$/i.test(file.name);

  function sync() {
    const origin = getOrigin(), family = $('font-family').value.trim();
    $('font-files').disabled = locked();
    $('font-family').disabled = locked();
    $('font-select-after').disabled = locked();
    $('font-send').disabled = locked() || !origin || !picked.some(item => item.state !== 'done') || !validFontFamily(family);
    $('font-send').hidden = sending;
    $('font-stop').hidden = !sending;
    $('font-stop').disabled = Boolean(controller?.signal.aborted);
    $('font-clear').hidden = !picked.length || sending;
    $('font-refresh').disabled = locked() || !origin;
    $('reading-settings').disabled = locked() || !origin || !settings;
    for (const button of $('font-installed').querySelectorAll('button')) button.disabled = locked();
    $('font-family').setAttribute('aria-invalid', String(Boolean(family) && !validFontFamily(family)));
  }

  // --- Picked files and in-browser preview ---------------------------------
  function renderPicked() {
    const list = $('font-picked'); list.replaceChildren();
    for (const item of picked) {
      const row = make('li'); row.dataset.state = item.state;
      const info = make('div', 'file-info');
      info.append(make('span', 'file-name', item.file.name));
      const target = item.target ? `→ ${item.target}` : '';
      const labels = {waiting: target, sending: `${Math.floor(item.progress * 100)}% · отправляем`, done: 'На читалке', error: item.error};
      info.append(make('span', 'file-detail', labels[item.state]));
      const remove = make('button', '', '×'); remove.type = 'button'; remove.disabled = locked();
      remove.setAttribute('aria-label', `Убрать ${item.file.name}`);
      remove.onclick = () => { picked = picked.filter(i => i !== item); renderPicked(); preview(); sync(); };
      row.append(info, make('span', 'file-size', formatSize(item.file.size)), remove);
      list.append(row);
    }
    if (!familyEdited) {
      const names = [...new Set(picked.map(item => { try { return fontFamilyName(item.file.name); } catch { return ''; } }).filter(Boolean))];
      $('font-family').value = names[0] || '';
    }
    familyHint();
  }
  function familyHint() {
    const family = $('font-family').value.trim();
    const names = [...new Set(picked.map(item => { try { return fontFamilyName(item.file.name); } catch { return ''; } }).filter(Boolean))];
    const exists = fonts?.families.some(f => f.name === family);
    $('font-family-hint').textContent = !family ? 'Латиница, цифры, «-» и «_». Так шрифт будет называться в меню читалки.'
      : !validFontFamily(family) ? 'Только латиница, цифры, «-» и «_», до 31 символа.'
      : exists ? `Семейство ${family} уже есть — файлы добавятся к нему.`
      : names.length > 1 ? 'Похоже, выбраны разные шрифты. Все файлы попадут в одно семейство — загружайте шрифты по одному.'
      : 'Так шрифт будет называться в меню читалки.';
  }
  async function preview() {
    const id = ++previewId;
    const vector = picked.find(item => isVector(item.file));
    const sample = $('font-specimen');
    if (!vector) {
      sample.style.removeProperty('--specimen-font');
      $('font-specimen-label').textContent = picked.length ? 'Файлы .cpfont уже подготовлены для e-ink — предпросмотр покажет сама читалка' : 'Предпросмотр шрифта';
      return;
    }
    try {
      const face = new FontFace(`polka-preview-${id}`, await vector.file.arrayBuffer());
      await face.load();
      if (id !== previewId) return;
      document.fonts.add(face);
      sample.style.setProperty('--specimen-font', `"polka-preview-${id}"`);
      $('font-specimen-label').textContent = `Так выглядит ${vector.file.name}`;
    } catch {
      if (id !== previewId) return;
      sample.style.removeProperty('--specimen-font');
      $('font-specimen-label').textContent = `Браузер не смог открыть ${vector.file.name}. Возможно, файл повреждён.`;
    }
  }
  function addFiles(files) {
    if (locked()) return;
    const rejected = [];
    for (const file of files) {
      if (!FONT_FILE.test(file.name)) { rejected.push(file.name); continue; }
      if (picked.some(i => i.file.name === file.name && i.file.size === file.size && i.state !== 'done')) continue;
      let target = '';
      try { target = fontFileName(file.name); } catch (error) { rejected.push(file.name); status(error.message); continue; }
      picked.push({file, target, state: 'waiting', progress: 0, error: ''});
    }
    if (rejected.length) status(`Пропущено: ${rejected.join(', ')}. Подходят .ttf, .otf и .cpfont с понятным именем.`);
    else if (picked.length) status(getOrigin() ? 'Проверьте название и загрузите на читалку.' : 'Подключите читалку, чтобы загрузить шрифт.');
    renderPicked(); preview(); sync();
  }
  $('font-files').onchange = event => { addFiles(event.target.files); event.target.value = ''; };
  const zone = $('font-drop');
  for (const name of ['dragenter', 'dragover']) zone.addEventListener(name, event => { event.preventDefault(); event.stopPropagation(); if (!locked()) zone.classList.add('dragover'); });
  for (const name of ['dragleave', 'drop']) zone.addEventListener(name, event => { event.preventDefault(); event.stopPropagation(); zone.classList.remove('dragover'); });
  zone.addEventListener('drop', event => addFiles(event.dataTransfer.files));
  $('font-family').addEventListener('input', () => { familyEdited = true; familyHint(); sync(); });
  $('font-clear').onclick = () => { picked = []; familyEdited = false; renderPicked(); preview(); status('Можно выбрать другие файлы.'); sync(); };

  // --- Upload -----------------------------------------------------------------
  $('font-send').onclick = async () => {
    const origin = getOrigin(), family = $('font-family').value.trim();
    if (locked() || !origin || !validFontFamily(family)) return;
    const pending = picked.filter(item => item.state !== 'done');
    if (!pending.length) return;
    if (fonts && !fonts.families.some(f => f.name === family) && fonts.maxFamilies && fonts.families.length >= fonts.maxFamilies) {
      status(`На читалке уже ${fonts.families.length} семейств — это максимум. Удалите ненужный шрифт.`); return;
    }
    controller = new AbortController(); sending = true; setBusy(true); sync();
    let done = 0;
    try {
      for (const item of pending) {
        if (controller.signal.aborted) break;
        item.error = ''; item.progress = 0;
        if (fonts && !fonts.vectorFonts && isVector(item.file)) {
          item.state = 'error'; item.error = 'Эта читалка без PSRAM: нужен .cpfont, TTF/OTF не подойдёт.'; renderPicked(); continue;
        }
        item.state = 'sending'; renderPicked();
        status(`Загружаем ${item.target} в семейство ${family}…`);
        try {
          await uploadFont(origin, family, item.file, controller.signal, value => { item.progress = value; renderPicked(); });
          item.state = 'done'; done++;
        } catch (error) {
          item.state = 'error';
          item.error = error.name === 'AbortError' ? 'Остановлено.'
            : /^HTTP 400/.test(error.message) ? 'Читалка не приняла файл: он повреждён или формат не поддерживается.'
            : error.message;
          if (error.name === 'AbortError' || !/^HTTP/.test(error.message)) break;
        }
        renderPicked();
      }
    } finally {
      const stopped = controller.signal.aborted;
      sending = false; setBusy(false); renderPicked();
      if (done) {
        await refresh();
        let selected = false;
        if ($('font-select-after').checked && !stopped) selected = await selectFamily(family, false);
        status(`Загружено файлов: ${done} из ${pending.length}.` + (selected ? ` ${family} — теперь шрифт для чтения. Откройте книгу, чтобы увидеть его.` : ' Шрифт появится в Настройки → Читалка → Шрифт.'));
      } else {
        status(stopped ? 'Загрузка остановлена. Неполный файл читалка удалит сама.' : picked.find(i => i.state === 'error')?.error || 'Ничего не загружено.');
      }
      sync();
    }
  };
  $('font-stop').onclick = () => { controller?.abort(); status('Останавливаем…'); sync(); };

  // --- Installed families -----------------------------------------------------
  function fontSetting(key) { return settings?.find(s => s.key === key); }
  function currentFamily() {
    const s = fontSetting('fontFamily');
    return s && Array.isArray(s.options) ? s.options[Number(s.value)] : undefined;
  }
  function renderInstalled() {
    const list = $('font-installed'); list.replaceChildren();
    const empty = $('font-installed-status');
    const origin = getOrigin();
    empty.hidden = Boolean(fonts?.families.length);
    empty.textContent = !origin ? 'Подключите читалку, чтобы увидеть её шрифты.'
      : loading ? 'Смотрим, какие шрифты есть на читалке…'
      : fontsError || 'Своих шрифтов пока нет — только встроенные. Добавьте первый слева.';
    if (!fonts) return;
    const active = currentFamily();
    for (const family of fonts.families) {
      const row = make('li');
      if (family.name === active) row.classList.add('active');
      const info = make('div', 'file-info');
      const name = make('span', 'file-name', family.name);
      if (family.name === active) name.append(make('span', 'font-badge', 'читаете им'));
      const kinds = [...new Set(family.files.map(f => (f.name.match(FONT_FILE)?.[1] || '').toUpperCase()).filter(Boolean))].join(' + ');
      const bytes = family.files.reduce((n, f) => n + f.size, 0);
      const sizes = family.sizes.length ? `${family.sizes.join(', ')} pt` : 'любой размер';
      info.append(name, make('span', 'file-detail', `${kinds || 'шрифт'} · ${sizes} · ${formatSize(bytes)}`));
      const pick = make('button', 'secondary', family.name === active ? 'Выбран' : 'Читать им');
      pick.type = 'button'; pick.disabled = locked() || family.name === active || !fontSetting('fontFamily');
      pick.onclick = () => selectFamily(family.name, true);
      const remove = make('button', 'text-button', 'Удалить'); remove.type = 'button'; remove.disabled = locked();
      remove.onclick = () => askDelete(family.name);
      row.append(info, pick, remove); list.append(row);
    }
    $('font-count').textContent = fonts.families.length ? `${fonts.families.length}${fonts.maxFamilies ? ` из ${fonts.maxFamilies}` : ''}` : '';
    $('font-format-hint').textContent = fonts.vectorFonts
      ? 'Ваша читалка понимает TTF и OTF напрямую — подойдёт почти любой шрифт с кириллицей. Можно загрузить и .cpfont.'
      : 'Эта читалка без PSRAM принимает только .cpfont (их же можно скачать на самой читалке: Настройки → Читалка → Управление шрифтами).';
  }
  function askDelete(name) {
    if (locked()) return;
    pendingDelete = name;
    $('font-dialog-text').textContent = `Шрифт ${name} будет удалён с карты памяти вместе со всеми размерами.` + (name === currentFamily() ? ' Сейчас вы читаете им — читалка вернётся к встроенному шрифту.' : '');
    $('font-dialog').showModal();
  }
  $('font-dialog-cancel').onclick = () => $('font-dialog').close();
  $('font-dialog-form').onsubmit = async event => {
    event.preventDefault(); $('font-dialog').close();
    const origin = getOrigin(), name = pendingDelete;
    if (!origin || !name || locked()) return;
    setBusy(true);
    try {
      if (name === currentFamily()) await saveSettings(origin, {fontFamily: 0});
      await deleteFont(origin, name);
      status(`Шрифт ${name} удалён.`);
    } catch (error) { status(`Не удалось удалить ${name}. ${error.message}`); }
    finally { setBusy(false); await refresh(); }
  };
  async function selectFamily(name, report) {
    const origin = getOrigin(), setting = fontSetting('fontFamily');
    const index = setting?.options?.indexOf(name) ?? -1;
    if (!origin || index < 0) { if (report) settingsStatus(`Читалка пока не видит ${name} в списке шрифтов. Нажмите «Обновить».`); return false; }
    return applySetting('fontFamily', index, report ? `Шрифт для чтения: ${name}.` : '');
  }

  // --- Reader text settings (rendered from the device's own list) -------------
  async function applySetting(key, value, message = 'Сохранено на читалке.') {
    const origin = getOrigin();
    if (!origin) return false;
    setBusy(true);
    let ok = false;
    try {
      const reply = await (await saveSettings(origin, {[key]: value})).text();
      if (/Applied 0 /.test(reply)) throw new Error('Читалка не приняла это значение.');
      ok = true;
      if (message) settingsStatus(message);
    } catch (error) { settingsStatus(`Не сохранилось. ${error.message}`); }
    finally {
      setBusy(false);
      // Size options depend on the selected family, so re-read after every change.
      await refresh({fontsToo: false});
    }
    return ok;
  }
  function renderSettings() {
    const box = $('reading-fields'); box.replaceChildren();
    const anchor = fontSetting('fontFamily');
    $('reading-settings').hidden = !anchor;
    if (!anchor) {
      settingsStatus(getOrigin() && !loading ? settingsError || 'Эта прошивка не отдаёт настройки текста по Wi-Fi.' : '');
      return;
    }
    // Category names come localized from the device; take whatever Reader is called there.
    for (const s of settings.filter(s => s.category === anchor.category)) {
      const id = `rs-${s.key}`;
      const field = make('div', `reading-field reading-${s.type}`);
      if (s.type === 'enum' && Array.isArray(s.options)) {
        const label = make('label', '', s.name || s.key); label.htmlFor = id;
        const select = make('select'); select.id = id;
        s.options.forEach((text, i) => { const o = make('option', '', String(text)); o.value = String(i); select.append(o); });
        select.value = String(Number(s.value) || 0);
        select.onchange = () => applySetting(s.key, Number(select.value), s.key === 'fontFamily' ? `Шрифт для чтения: ${s.options[select.value]}.` : `${s.name}: ${s.options[select.value]}.`);
        field.append(label, select);
      } else if (s.type === 'toggle') {
        const label = make('label', 'reading-switch'); label.htmlFor = id;
        const box = make('input'); box.type = 'checkbox'; box.id = id; box.checked = Boolean(Number(s.value));
        box.onchange = () => applySetting(s.key, box.checked ? 1 : 0, `${s.name}: ${box.checked ? 'вкл' : 'выкл'}.`);
        label.append(box, make('span', '', s.name || s.key));
        field.append(label);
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

  // --- Loading ------------------------------------------------------------------
  async function refresh({fontsToo = true} = {}) {
    const origin = getOrigin();
    if (!origin) { reset(); return; }
    loading = true; sync(); renderInstalled();
    // Fonts first: listing the fonts makes the firmware pick up new families,
    // which the settings list then offers in fontFamily.
    if (fontsToo) {
      try { fonts = await listFonts(origin); fontsError = ''; }
      catch (error) {
        fonts = null;
        fontsError = /^HTTP 404/.test(error.message) ? 'Эта прошивка не умеет принимать шрифты по Wi-Fi. Нужен CrossPoint 2.0 или новее.' : `Не удалось получить список шрифтов. ${error.message}`;
      }
    }
    try { settings = await getSettings(origin); settingsError = ''; }
    catch (error) { settings = null; settingsError = `Не удалось прочитать настройки. ${error.message}`; }
    loading = false;
    if (origin !== getOrigin()) return;
    renderInstalled(); renderSettings(); familyHint(); sync();
  }
  function reset() {
    fonts = null; settings = null; fontsError = ''; settingsError = ''; loading = false;
    $('font-count').textContent = ''; settingsStatus('');
    renderInstalled(); renderSettings(); sync();
  }
  $('font-refresh').onclick = () => refresh();
  renderPicked(); preview(); reset();
  return {sync, refresh, reset, isSending: () => sending};
}
