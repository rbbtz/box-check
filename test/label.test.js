import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { even, gray, ink, tilt } from '../src/image.js';
import { combine, decide, fromText, goodGtin } from '../src/label.js';
import { index } from '../src/match.js';

const G = '10889981055813', H = '05391517930405';
const REC = [
  { id: 'A', cls: 'Class II', firm: 'Maker One, Inc.', product: 'Putty REF: 56300050', reason: 'x', codes: `UDI:${G}/Lot Code: 1013004, 2067034` },
  { id: 'B', cls: 'Class II', firm: 'Other Labs', product: 'Syringe Model No. AG-AS3085', reason: 'x', codes: `UDI: ${H}; Lot: 25I23009` },
];
const idx = index(REC), v = (l, t) => decide({ by: {}, ...l }, idx, t).verdict, code = { gtin: 'code', lot: 'code' };

test('a product number checks itself', () => {
  assert.ok(goodGtin(G) && goodGtin('09521234543213') && goodGtin('012345678905'));
  assert.ok(!goodGtin('10889981055814') && !goodGtin('') && !goodGtin('123'));
  for (let i = 0; i < 14; i++) assert.ok(!goodGtin(G.slice(0, i) + ((Number(G[i]) + 1) % 10) + G.slice(i + 1)), 'one wrong digit is always caught');
});
test('reads a barcode with and without separators', () => {
  assert.deepEqual((({ gtin, lot, expires }) => [gtin, lot, expires])(combine([`01${G}1728063010ABC123\x1d21SN9`], '')), [G, 'ABC123', '280630']);
  assert.equal(combine([`(01)${G}(17)280630(10)ABC123`], '').lot, 'ABC123');
  assert.equal(combine([G, '10ABC123'], '').lot, 'ABC123');
});
test('reads print, and trusts a barcode over it', () => {
  const t = 'REF AG-AS3085\nLOT 25I23009\nEXP 2028-06-30';
  assert.deepEqual((({ lot, catalog, expires }) => [lot, catalog, expires])(fromText(t)), ['25I23009', 'AG-AS3085', '2028-06-30']);
  const c = combine([`(01)${G}(10)1013004`], t);
  assert.deepEqual([c.lot, c.by.lot, c.by.catalog], ['1013004', 'code', 'words']);
  assert.equal(fromText('LOT 39376338 (01)00191506062620(17)280630(10)39376 338').lot, '39376338');
  assert.equal(fromText('REF Knee\nLOT number').lot, '');
});
test('a recalled lot is a stop', () => { assert.equal(v({ gtin: G, lot: '1013004', by: code }), 'pull'); assert.equal(v({ catalog: '56300050', lot: '1013004' }), 'pull'); });
test('another lot is cleared from a barcode or typing, never from print', () => {
  assert.equal(v({ gtin: G, lot: '9999999', by: code }), 'clear');
  assert.equal(v({ gtin: G, lot: '9999999', by: { gtin: 'typed', lot: 'typed' } }), 'clear');
  assert.equal(v({ gtin: G, lot: '9999999', by: { gtin: 'code', lot: 'words' } }), 'check');
});
test('a look-alike letter does not hide a recalled lot', () => {
  const d = decide({ gtin: H, lot: '25123009', by: { gtin: 'words', lot: 'words' } }, idx);
  assert.equal(d.verdict, 'check'); assert.match(d.hits[0].why, /25I23009/);
});
test('a lot with no product number is worth a look', () => assert.equal(v({ lot: '1013004', by: { lot: 'words' } }), 'check'));
test('an unknown product is only "not listed" when a barcode says so', () => {
  assert.equal(v({ gtin: '09521234543213', lot: 'Q1', by: code }), 'none');
  assert.equal(v({ catalog: 'ZZ-9', lot: 'Q12345', by: { lot: 'words', catalog: 'words' } }), 'check');
  assert.equal(v({}), 'blind');
});
test('every number in the real data that names one lot is found', () => {
  const w = { window: {} }; vm.createContext(w);
  for (const n of [1, 2]) vm.runInContext(readFileSync(new URL(`../data/recalls-${n}.js`, import.meta.url), 'utf8'), w);
  const all = w.window.RECALLS, real = index(all); let n = 0, clear = 0;
  for (const r of all) {
    const m = /(?:UDI|GTIN|DI)\D{0,12}(\d{14})\D{1,20}LOT\D{0,14}?([A-Z0-9][A-Z0-9-]{4,24})/i.exec(r.codes);
    if (!m || !goodGtin(m[1]) || !/\d/.test(m[2])) continue;
    n++; if (['clear', 'none', 'blind'].includes(decide({ gtin: m[1], lot: m[2], by: code }, real).verdict)) clear++;
  }
  assert.ok(n > 300, String(n)); assert.equal(clear, 0);
});
test('straightens tilted lines', () => {
  const w = 400, h = 300;
  for (const deg of [-18, 0, 9]) {
    const a = (deg * Math.PI) / 180, g = new Uint8ClampedArray(w * h).fill(230);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v2 = (y - h / 2) * Math.cos(a) - (x - w / 2) * Math.sin(a), u = (x - w / 2) * Math.cos(a) + (y - h / 2) * Math.sin(a); if (Math.abs(u) < 130 && Math.abs(v2) < 90 && ((v2 + 900) % 30) < 9) g[y * w + x] = 30; }
    assert.ok(Math.abs(tilt(ink(even(g, w, h)), w, h) - deg) <= 1, `${deg}`);
  }
});
test('a shadow is not ink', () => {
  const w = 300, h = 200, px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.fill(60 + 150 * ((i % w) / w), i * 4, i * 4 + 3);
  assert.equal(ink(even(gray(px, w, h), w, h)).filter((q) => q === 0).length, 0);
});
