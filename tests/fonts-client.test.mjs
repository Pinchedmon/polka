import test from 'node:test';
import assert from 'node:assert/strict';
import {fontFileName, fontFamilyName, validFontFamily, listFonts, uploadFont, deleteFont, getSettings} from '../docs/client.mjs';

test('font file names are made firmware-safe, transliterating Cyrillic', () => {
  assert.equal(fontFileName('Literata_14.cpfont'), 'Literata_14.cpfont');
  assert.equal(fontFileName('PT Serif Bold.TTF'), 'PT_Serif_Bold.ttf');
  assert.equal(fontFileName('Шрифт-Жирный.otf'), 'Shrift-Zhirnyy.otf');
  assert.equal(fontFileName('Noto (v2.1).ttf'), 'Noto_v2_1.ttf');
  for (const name of ['book.epub', 'font.ttc', '漢字.ttf', '.ttf']) assert.throws(() => fontFileName(name));
});
test('family name follows the reader page rule and fits the 31-char setting', () => {
  assert.equal(fontFamilyName('Literata_14.cpfont'), 'Literata');
  assert.equal(fontFamilyName('Bookerly-BoldItalic.ttf'), 'Bookerly');
  assert.equal(fontFamilyName('Bookerly.ttf'), 'Bookerly');
  assert.equal(fontFamilyName('PT Serif Regular.ttf'), 'PT_Serif');
  assert.ok(fontFamilyName(`${'A'.repeat(50)}-Regular.ttf`).length <= 31);
  assert.ok(validFontFamily('Noto_Sans-2'));
  for (const name of ['', 'a b', 'a/b', '..', 'Шрифт', 'A'.repeat(32)]) assert.equal(validFontFamily(name), false);
});
test('font list and settings are validated', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({maxFamilies: 128, vectorFonts: true, families: [
    {name: 'Zeta', sizes: [12, 14], files: [{name: 'Zeta_12.cpfont', size: 100}]}, {name: 'Alpha', sizes: [], files: [{name: 'Alpha.ttf', size: 5}]}, null]})));
  const fonts = await listFonts('http://crosspoint.local');
  assert.equal(fonts.vectorFonts, true);
  assert.deepEqual(fonts.families.map(f => f.name), ['Alpha', 'Zeta']);
  mock.mock.mockImplementation(async () => new Response('[{"key":"fontFamily","type":"enum","value":1,"options":["Noto","Alpha"]},{"bad":1}]'));
  assert.deepEqual((await getSettings('http://crosspoint.local')).map(s => s.key), ['fontFamily']);
  mock.mock.mockImplementation(async () => new Response('{"oops":1}'));
  await assert.rejects(listFonts('http://crosspoint.local'), /неожиданный список шрифтов/);
});
test('font delete sends JSON family', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/fonts/delete');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), {family: 'Literata'});
    return new Response('{"ok":true}');
  });
  await deleteFont('http://crosspoint.local', 'Literata');
});
class FakeXHR {
  static last;
  constructor() { FakeXHR.last = this; this.upload = {}; }
  open(method, url) { this.method = method; this.url = url; }
  send(body) { this.body = body; }
  abort() { this.onabort(); }
  respond(status, text = '') { this.status = status; this.responseText = text; this.onload(); }
}
test('font upload sends family first and a sanitized file name', async t => {
  globalThis.XMLHttpRequest = FakeXHR;
  t.after(() => { delete globalThis.XMLHttpRequest; });
  const file = Object.assign(new Blob(['\0\x01\0\0font']), {name: 'Мой шрифт.ttf'});
  const p = uploadFont('http://crosspoint.local', 'Moy', file, new AbortController().signal, () => {});
  const xhr = FakeXHR.last;
  assert.equal(new URL(xhr.url).pathname, '/api/fonts/upload');
  assert.equal(new URL(xhr.url).searchParams.get('family'), 'Moy');
  assert.deepEqual([...xhr.body.keys()], ['family', 'file']);
  assert.equal(xhr.body.get('file').name, 'Moy_shrift.ttf');
  xhr.respond(400, '{"error":"Invalid font file"}');
  await assert.rejects(p, /HTTP 400/);
  assert.throws(() => uploadFont('http://crosspoint.local', 'bad name', file, new AbortController().signal, () => {}));
});
