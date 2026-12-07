export function deviceOrigin(value) {
  const text = value.trim();
  if (!text) throw new Error('Введите адрес с экрана читалки.');
  let url;
  try { url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`); }
  catch { throw new Error('Не удалось разобрать адрес. Пример: 192.168.1.100'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname) {
    throw new Error('Нужен HTTP-адрес читалки без логина и пароля.');
  }
  return url.origin;
}
export function childPath(parent, name) {
  if (!name.trim() || /[/\\\x00-\x1f\x7f]/.test(name) || name === '.' || name === '..') {
    throw new Error('Название не должно содержать слеши, управляющие символы или состоять из точек.');
  }
  return `${parent === '/' ? '' : parent}/${name}`;
}
export function parentPath(path) { return path.slice(0, path.lastIndexOf('/')) || '/'; }
export function formatSize(bytes) {
  if (!bytes) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const n = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${new Intl.NumberFormat('ru', {maximumFractionDigits: n ? 1 : 0}).format(bytes / 1024 ** n)} ${units[n]}`;
}
export function endpoint(origin, route, params = {}) {
  const url = new URL(route, `${origin}/`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.href;
}
export const connectionHelp = 'Проверьте File Transfer, общую Wi-Fi сеть и разрешение браузера на локальную сеть. Для GitHub Pages нужна прошивка с CORS. Если браузер блокирует запрос, откройте встроенный интерфейс читалки по ссылке в инструкции.';
export async function request(origin, route, {params, ...options} = {}) {
  let response;
  try {
    response = await fetch(endpoint(origin, route, params), {
      mode: 'cors', credentials: 'omit', cache: 'no-store',
      targetAddressSpace: 'local', signal: AbortSignal.timeout(15000), ...options,
    });
  } catch {
    if (options.signal?.aborted) throw options.signal.reason;
    throw new Error(connectionHelp);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 250)}`);
  return response;
}
export async function listFiles(origin, path) {
  const data = await (await request(origin, '/api/files', {params: {path}})).json();
  if (!Array.isArray(data) || data.some(f => !f || typeof f.name !== 'string' || typeof f.isDirectory !== 'boolean')) {
    throw new Error('Читалка вернула неожиданный список файлов.');
  }
  return data.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name, 'ru'));
}
export function upload(origin, path, file, signal, onProgress, {overwrite = false} = {}) {
  const form = new FormData();
  form.append('file', file, file.name);
  return sendForm(endpoint(origin, '/upload', overwrite ? {path, overwrite: '1'} : {path}), form, signal, onProgress);
}
function sendForm(url, form, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = (error) => {
      signal.removeEventListener('abort', abort);
      error ? reject(error) : resolve();
    };
    xhr.open('POST', url);
    xhr.timeout = 300000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    xhr.onload = () => finish(xhr.status >= 200 && xhr.status < 300 ? null : new Error(`HTTP ${xhr.status}: ${xhr.responseText.slice(0, 250)}`));
    xhr.onerror = () => finish(new Error(connectionHelp));
    xhr.ontimeout = () => finish(new Error('Читалка не ответила за 5 минут. Проверьте файл на устройстве перед повторной отправкой.'));
    xhr.onabort = () => finish(new DOMException('Передача остановлена', 'AbortError'));
    signal.addEventListener('abort', abort, {once: true});
    if (signal.aborted) { signal.removeEventListener('abort', abort); reject(new DOMException('Передача остановлена', 'AbortError')); return; }
    xhr.send(form);
  });
}

// Fonts (CrossPoint 2.x): /api/fonts, /api/fonts/upload?family=, /api/fonts/delete.
// Firmware accepts family and file names of [A-Za-z0-9_-] only; .ttf/.otf need PSRAM (X4 Pro).
export const FONT_FILE = /\.(cpfont|ttf|otf)$/i;
const TRANSLIT = {а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya',і:'i',ї:'yi',є:'ye',ґ:'g'};
export function safeFontToken(text, max) {
  const latin = [...text].map(ch => {
    const low = ch.toLowerCase(), t = TRANSLIT[low];
    return t === undefined ? ch : ch === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
  }).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return latin.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^[_-]+/, '').slice(0, max).replace(/[_-]+$/, '');
}
export function fontFileName(name) {
  const match = name.match(FONT_FILE);
  if (!match) throw new Error(`«${name}» — не шрифт. Нужен файл .ttf, .otf или .cpfont.`);
  const base = safeFontToken(name.slice(0, -match[0].length), 60);
  if (!/[A-Za-z0-9]/.test(base)) throw new Error(`Не получилось составить имя для «${name}». Переименуйте файл латиницей.`);
  return `${base}.${match[1].toLowerCase()}`;
}
// Same rule as the reader's own Fonts page: drop the trailing _size or -Style token.
export function fontFamilyName(fileName) {
  const stem = fontFileName(fileName).replace(FONT_FILE, '');
  const cut = Math.max(stem.lastIndexOf('-'), stem.lastIndexOf('_'));
  return safeFontToken(cut > 0 ? stem.slice(0, cut) : stem, 31);
}
export function validFontFamily(name) { return /^[A-Za-z0-9_-]{1,31}$/.test(name); }
export async function listFonts(origin, options = {}) {
  const data = await (await request(origin, '/api/fonts', options)).json();
  if (!data || !Array.isArray(data.families)) throw new Error('Читалка вернула неожиданный список шрифтов.');
  return {
    vectorFonts: data.vectorFonts === true,
    maxFamilies: Number(data.maxFamilies) || 0,
    families: data.families.filter(f => f && typeof f.name === 'string').map(f => ({
      name: f.name,
      sizes: Array.isArray(f.sizes) ? f.sizes.filter(Number.isFinite) : [],
      files: Array.isArray(f.files) ? f.files.filter(x => x && typeof x.name === 'string').map(x => ({name: x.name, size: Number(x.size) || 0})) : [],
    })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
export function uploadFont(origin, family, file, signal, onProgress) {
  if (!validFontFamily(family)) throw new Error('Название семейства: латиница, цифры, «-» и «_», до 31 символа.');
  const form = new FormData();
  form.append('family', family);
  form.append('file', file, fontFileName(file.name));
  return sendForm(endpoint(origin, '/api/fonts/upload', {family}), form, signal, onProgress);
}
export function deleteFont(origin, family, options = {}) {
  return request(origin, '/api/fonts/delete', {...options, method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({family})});
}
export async function getSettings(origin, options = {}) {
  const data = await (await request(origin, '/api/settings', options)).json();
  if (!Array.isArray(data)) throw new Error('Читалка вернула неожиданный список настроек.');
  return data.filter(s => s && typeof s.key === 'string' && typeof s.type === 'string');
}
export function saveSettings(origin, values, options = {}) {
  return request(origin, '/api/settings', {...options, method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values)});
}
