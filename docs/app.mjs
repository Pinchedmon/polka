import {initWallpaperEditor} from './wallpaper.mjs?v=20261207-3';
import {initFontManager} from './fonts.mjs?v=20261207-3';
import {deviceOrigin, childPath, parentPath, formatSize, request, listFiles, upload} from './client.mjs?v=20261207-1';
let wallpaperEditor, fontManager;
const $ = id => document.getElementById(id);
let origin = null, path = '/', remote = [], queue = [], busy = false, transferring = false, connecting = false, controller;
try { $('address').value = localStorage.getItem('polka-address') || 'crosspoint.local'; } catch { /* Storage may be disabled. */ }
function notice(message = '') { $('notice').textContent = message; $('notice').hidden = !message; }
function connectNotice(message = '') { $('connect-notice').textContent = message; $('connect-notice').hidden = !message; }
const VIEWS = ['connect', 'menu', 'books', 'fonts', 'wallpaper'];
let view = '';
function route() {
  const wanted = location.hash.slice(1);
  const next = !origin ? 'connect' : VIEWS.includes(wanted) && wanted !== 'connect' ? wanted : 'menu';
  $('device-bar').hidden = !origin;
  if (next === view) return;
  view = next;
  for (const name of VIEWS) $(`step-${name}`).hidden = name !== next;
  window.scrollTo(0, 0);
  if (next === 'fonts') fontManager?.refresh();
  if (next === 'books' && origin && !busy) openFolder(path);
  $(`step-${next}`).querySelector('h1')?.focus({preventScroll: true});
}
function deviceName(id) {
  return (id || 'xteink').split(/[_\s-]+/).map(w => /^x\d/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
function link() {
  try { $('device-link').href = `${deviceOrigin($('address').value)}/files`; }
  catch { $('device-link').removeAttribute('href'); }
}
function controls() {
  $('connect').disabled = busy;
  $('disconnect').disabled = busy;
  $('address').disabled = busy;
  $('refresh').disabled = busy || !origin;
  $('up').disabled = busy || !origin || path === '/';
  $('new-folder').disabled = busy || !origin;
  $('hotspot').disabled = busy;
  $('files').disabled = busy;
  $('file-search').disabled = !origin;
  $('clear-done').disabled = busy;
  $('drop').setAttribute('aria-disabled', String(busy));
  $('send').disabled = busy || !origin || !queue.some(item => item.state === 'waiting' || item.state === 'error');
  $('send').hidden = transferring;
  $('cancel').hidden = !transferring;
  $('cancel').disabled = transferring && Boolean(controller?.signal.aborted);
  $('destination').textContent = path;
  renderBreadcrumbs();
  syncVisuals();
  wallpaperEditor?.sync();
  fontManager?.sync();
}
function make(tag, className, text) {
  const node = document.createElement(tag); if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function glyph(symbol) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('file-glyph'); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#icon-${symbol}`); svg.append(use); return svg;
}
function syncVisuals() {
  const state = connecting ? 'connecting' : transferring ? 'transferring' : origin ? 'connected' : 'offline';
  document.querySelector('.connection').dataset.state = state;
  const labels = {offline: 'Не подключена', connecting: 'Подключаем…', connected: 'На связи', transferring: 'Передаём'};
  $('connection-label').textContent = labels[state];
  $('bar-stamp').textContent = labels[state];
  const done = queue.filter(item => item.state === 'done').length;
  $('connect').textContent = connecting ? 'Подключаем…' : origin ? 'Подключено' : 'Подключить';
  const pending = queue.filter(item => item.state === 'waiting' || item.state === 'error').length;
  $('send').textContent = pending ? `Отправить (${pending})` : 'Отправить';
  $('clear-done').hidden = !done;
  $('overall').hidden = !transferring && !queue.some(item => item.state === 'done' || item.state === 'error');
  const total = queue.reduce((sum, item) => sum + item.file.size, 0);
  const sent = queue.reduce((sum, item) => sum + item.file.size * (item.state === 'done' ? 1 : item.state === 'sending' ? item.progress : 0), 0);
  const percent = total ? Math.floor(sent / total * 100) : queue.length ? Math.floor(done / queue.length * 100) : 0;
  $('overall-label').textContent = transferring ? 'Передаём на читалку' : `На читалке: ${done} из ${queue.length}`;
  $('overall-value').textContent = `${percent}%`;
  $('overall-fill').style.transform = `scaleX(${percent / 100})`;
  $('overall-progress').setAttribute('aria-valuenow', String(percent));
}
function renderBreadcrumbs() {
  const root = make('button', '', 'Карта'); root.type = 'button'; root.disabled = busy || !origin;
  root.onclick = () => openFolder('/');
  const nodes = [root];
  let current = '';
  for (const part of path.split('/').filter(Boolean)) {
    current += `/${part}`; const target = current;
    const separator = make('span', '', '›'); separator.setAttribute('aria-hidden', 'true');
    const button = make('button', '', part); button.type = 'button'; button.disabled = busy || !origin;
    button.onclick = () => openFolder(target); nodes.push(separator, button);
  }
  nodes.at(-1).setAttribute('aria-current', 'location');
  $('folder-path').replaceChildren(...nodes);
}
function renderQueue() {
  const container = $('queue');
  const keep = new Set(queue.map(item => item.nodes?.row));
  for (const row of [...container.children]) if (!keep.has(row)) row.remove();
  $('queue-count').textContent = queue.length ? `${queue.length} шт., ${formatSize(queue.reduce((n, i) => n + i.file.size, 0))}` : 'Очередь пуста';
  for (const item of queue) {
    if (!item.nodes) {
      const row = make('li'), icon = glyph('book'), info = make('div', 'file-info');
      const progress = make('progress'); progress.max = 1;
      progress.setAttribute('aria-label', `Отправка ${item.file.name}`);
      const detail = make('span', 'file-detail');
      info.append(make('span', 'file-name', item.file.name), progress, detail);
      const remove = make('button', '', '×'); remove.type = 'button';
      remove.setAttribute('aria-label', `Убрать ${item.file.name}`);
      remove.onclick = () => { queue = queue.filter(i => i !== item); renderQueue(); controls(); };
      row.append(icon, info, make('span', 'file-size', formatSize(item.file.size)), remove);
      item.nodes = {row, icon, progress, detail, remove}; container.append(row);
    }
    const {row, icon, progress, detail, remove} = item.nodes;
    row.dataset.state = item.state;
    progress.hidden = item.state !== 'sending'; progress.value = item.progress;
    const labels = {waiting: 'В очереди', sending: item.progress >= 1 ? 'Сохраняем на читалке…' : `Отправлено ${Math.floor(item.progress * 100)}%`, done: 'Уже на читалке', error: item.error};
    detail.textContent = labels[item.state]; remove.disabled = busy;
    icon.firstChild.setAttribute('href', item.state === 'done' ? '#icon-check' : '#icon-book');
  }
  syncVisuals();
}
function renderRemote() {
  $('remote-files').replaceChildren();
  const query = $('file-search').value.trim().toLocaleLowerCase('ru');
  const filtered = remote.filter(file => file.name.toLocaleLowerCase('ru').includes(query));
  $('folder-status').hidden = filtered.length > 0;
  $('shelf-illustration').hidden = filtered.length > 0;
  $('folder-status').textContent = !origin
    ? 'Здесь появятся книги и папки. Подключите читалку, чтобы заглянуть на её Полку.'
    : query && !filtered.length ? 'По этому запросу ничего нет. Попробуйте другое название.' : 'В этой папке пока тихо. Самое время добавить хорошую книгу.';
  for (const file of filtered) {
    const row = make('li');
    if (file.isDirectory) {
      const button = make('button'); button.disabled = busy;
      button.append(glyph('folder'), make('span', '', file.name));
      button.setAttribute('aria-label', `Открыть папку ${file.name}`);
      button.onclick = () => { try { openFolder(childPath(path, file.name)); } catch (e) { notice(e.message); } };
      row.append(button);
    } else {
      row.append(glyph('book'), make('span', 'file-info file-name', file.name), make('span', 'file-size', formatSize(Math.max(0, Number(file.size) || 0))));
    }
    $('remote-files').append(row);
  }
}
function setBusy(value) { busy = value; controls(); renderQueue(); renderRemote(); }
async function openFolder(nextPath) {
  if (busy || !origin) return;
  notice(); setBusy(true);
  try { const files = await listFiles(origin, nextPath); path = nextPath; remote = files; $('file-search').value = ''; }
  catch (error) { notice(`Не удалось открыть папку. ${error.message}`); }
  finally { setBusy(false); }
}
$('address').addEventListener('input', () => {
  origin = null; path = '/'; remote = []; controls(); renderRemote();
  $('folder-status').textContent = 'Подключитесь к читалке по новому адресу.';
  $('device-status').textContent = 'Адрес изменён. Нажмите «Подключить».'; link(); notice();
  fontManager?.reset();
});
$('hotspot').onclick = () => { $('address').value = '192.168.4.1'; $('address').dispatchEvent(new Event('input')); $('address').focus(); };
$('connect-form').onsubmit = async event => {
  event.preventDefault(); if (busy) return;
  let target;
  try { target = deviceOrigin($('address').value); } catch (error) { connectNotice(error.message); return; }
  connectNotice(); notice(); connecting = true; $('file-search').value = ''; origin = null; path = '/'; remote = []; setBusy(true); link();
  $('device-status').textContent = 'Подключаемся… Разрешите браузеру доступ к локальной сети.';
  try {
    const status = await (await request(target, '/api/status')).json();
    if (!status || typeof status.version !== 'string') throw new Error('По этому адресу не найден API CrossPoint.');
    const files = await listFiles(target, '/');
    origin = target; remote = files;
    $('device-status').textContent = `Подключено: ${deviceName(status.device)}, прошивка ${status.version}`;
    $('bar-device').textContent = `${deviceName(status.device)}, ${new URL(target).host}`;
    try { localStorage.setItem('polka-address', target); } catch { /* Optional preference. */ }
  } catch (error) { $('device-status').textContent = 'Нет подключения. Проверьте адрес и что на читалке открыт File Transfer.'; connectNotice(error.message); }
  finally {
    connecting = false; setBusy(false);
    if (!origin) fontManager?.reset();
    if (origin && view === 'connect') location.hash = '#menu';
    route();
  }
};
$('disconnect').onclick = () => {
  if (busy) return;
  origin = null; path = '/'; remote = []; fontManager?.reset();
  $('device-status').textContent = 'Отключено. Чтобы продолжить, подключитесь снова.';
  controls(); renderRemote(); history.replaceState(null, '', location.pathname); route();
};
window.addEventListener('hashchange', route);
function addFiles(files) {
  if (busy) return;
  let invalid = false;
  for (const file of files) {
    try { childPath('/', file.name); } catch { invalid = true; continue; }
    if (queue.some(i => i.file.name === file.name && i.file.size === file.size && i.file.lastModified === file.lastModified && i.state !== 'done')) continue;
    queue.push({file, state: 'waiting', progress: 0, error: ''});
  }
  if (invalid) notice('Некоторые имена файлов содержат недопустимые символы. Переименуйте файлы и добавьте снова.');
  renderQueue(); controls();
}
$('files').onchange = event => { addFiles(event.target.files); event.target.value = ''; };
for (const name of ['dragenter', 'dragover']) $('drop').addEventListener(name, event => { event.preventDefault(); if (!busy) $('drop').classList.add('dragover'); });
for (const name of ['dragleave', 'drop']) $('drop').addEventListener(name, event => { event.preventDefault(); $('drop').classList.remove('dragover'); });
$('drop').addEventListener('drop', event => addFiles(event.dataTransfer.files));
window.addEventListener('dragover', event => event.preventDefault());
window.addEventListener('drop', event => event.preventDefault());
$('file-search').addEventListener('input', renderRemote);
$('clear-done').onclick = () => { if (busy) return; queue = queue.filter(item => item.state !== 'done'); renderQueue(); controls(); };
$('refresh').onclick = () => openFolder(path);
$('up').onclick = () => openFolder(parentPath(path));
$('send').onclick = async () => {
  if (busy || !origin) return;
  const target = origin, destination = path;
  const pending = queue.filter(item => item.state === 'waiting' || item.state === 'error');
  if (!pending.length) return;
  notice(); transferring = true; controller = new AbortController(); setBusy(true);
  try {
    // Refuse collisions before sending bytes; the firmware also refuses overwrite by default.
    const existing = new Set((await listFiles(target, destination)).map(file => file.name));
    for (const item of pending) {
      if (controller.signal.aborted) break;
      item.error = ''; item.progress = 0;
      if (existing.has(item.file.name)) {
        item.state = 'error'; item.error = 'Такое имя уже есть в папке. Переименуйте файл или выберите другую папку.'; renderQueue(); continue;
      }
      item.state = 'sending'; renderQueue();
      $('transfer-status').textContent = `Отправляем ${item.file.name} в ${destination}`;
      try {
        await upload(target, destination, item.file, controller.signal, value => { item.progress = value; renderQueue(); });
        item.state = 'done'; existing.add(item.file.name);
      } catch (error) {
        item.state = 'error';
        item.error = error.name === 'AbortError' ? 'Остановлено. На карте может остаться неполный файл.' : error.message;
        // On transport errors the server may still be writing. Require a deliberate retry.
        notice(item.error); break;
      }
      renderQueue();
    }
    if (!controller.signal.aborted) {
      try { remote = await listFiles(target, destination); }
      catch (error) { notice(`Передача завершена, но список файлов обновить не удалось. ${error.message}`); }
    }
  } catch (error) { notice(error.message); }
  finally {
    const stopped = controller.signal.aborted;
    transferring = false; setBusy(false);
    $('transfer-status').textContent = stopped ? 'Передача остановлена. Перед повторной отправкой проверьте файл на читалке.' : `Отправлено: ${pending.filter(i => i.state === 'done').length} из ${pending.length}.`;
  }
};
$('cancel').onclick = () => { if (controller) controller.abort(); $('cancel').disabled = true; $('transfer-status').textContent = 'Останавливаем передачу…'; };
$('new-folder').onclick = () => {
  if (busy || !origin) return;
  $('folder-name').value = ''; $('folder-error').textContent = ''; $('folder-dialog').showModal();
};
$('folder-cancel').onclick = () => $('folder-dialog').close();
$('folder-form').onsubmit = async event => {
  event.preventDefault(); if (busy || !origin) return;
  const name = $('folder-name').value.trim();
  try { childPath(path, name); } catch (error) { $('folder-error').textContent = error.message; return; }
  setBusy(true); $('folder-create').disabled = true; $('folder-cancel').disabled = true;
  try {
    await request(origin, '/mkdir', {method: 'POST', body: new URLSearchParams({path, name})});
    $('folder-dialog').close();
    remote = await listFiles(origin, path); notice();
  } catch (error) { $('folder-error').textContent = error.message; if (!$('folder-dialog').open) notice(error.message); }
  finally { setBusy(false); $('folder-create').disabled = false; $('folder-cancel').disabled = false; }
};
window.addEventListener('beforeunload', event => { if (transferring || wallpaperEditor?.isSending() || fontManager?.isSending()) { event.preventDefault(); event.returnValue = ''; } });
wallpaperEditor = initWallpaperEditor({getOrigin: () => origin, isBusy: () => busy, setBusy, onSaved: async () => { if (origin && !busy) await openFolder(path); }});
fontManager = initFontManager({getOrigin: () => origin, isBusy: () => busy, setBusy});
link(); controls(); renderRemote(); route();
// Reconnect to the last reader automatically; on failure the connect step simply stays open.
try { if (localStorage.getItem('polka-address')) $('connect-form').requestSubmit(); } catch { /* Storage may be disabled. */ }
