// Turns what a camera saw into a product number and a lot. No page code, so it can be tested.
import { bare, core, gs1, judge, lots, match } from './match.js';

/** The last digit of a GTIN is a sum of the others, so a misread number is caught. */
export function goodGtin(s) {
  const d = String(s ?? '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  const sum = [...d.slice(0, -1)].reverse().reduce((a, c, i) => a + Number(c) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(d.at(-1));
}
const WORD = '([A-Z0-9][A-Z0-9./-]{2,24})';
const pick = (t, re) => { for (const m of t.matchAll(re)) if (/\d/.test(m[1])) return m[1].replace(/[./-]+$/, ''); return ''; };
/** Reads the printed words. Letters and digits that look alike are left as they are, because a guess would be worse. */
export function fromText(text) {
  const t = text.toUpperCase().replace(/[|]/g, ' ').replace(/[ \t]+/g, ' ');
  const out = { gtin: '', lot: '', catalog: '', expires: '' };
  const human = /\(\s*0[1IL]\s*\)\s*((?:\d ?){14})/.exec(t);
  if (human) { const g = human[1].replace(/ /g, ''); if (goodGtin(g)) out.gtin = g; }
  if (!out.gtin) for (const m of t.matchAll(/\b(?:GTIN|UDI|DI)\b\D{0,4}(\d{12,14})\b/g)) if (goodGtin(m[1])) { out.gtin = m[1]; break; }
  // The lot is often printed twice. When one reading is a cut-off copy of the other, keep the whole one.
  const inline = pick(t, new RegExp(`\\((?:10)\\) ?${WORD}`, 'g')), named = pick(t, new RegExp(`\\b(?:LOT|BATCH)(?: ?(?:NO|NUMBER|CODE|#))?[.:# ]{1,3}${WORD}`, 'g'));
  out.lot = named.length >= inline.length ? named : inline;
  out.catalog = pick(t, new RegExp(`\\b(?:REF|CAT|CATALOG|MODEL)(?: ?(?:NO|NUMBER|#))?[.:# ]{1,3}${WORD}`, 'g'));
  const e = /\(17\) ?(\d{6})/.exec(t) ?? /\bEXP\w*[.: ]{1,3}(20\d\d-\d\d(?:-\d\d)?)/.exec(t);
  if (e) out.expires = e[1];
  return out;
}
/** Barcodes win, because they carry their own error check. Words fill the gaps. */
export function combine(codes, text) {
  const words = fromText(text), out = { gtin: '', lot: '', serial: '', catalog: words.catalog, expires: '', by: {} };
  for (const raw of codes) {
    const s = raw.replaceAll('<GS>', '\x1d').replaceAll('{GS}', '\x1d'), g = gs1(s);
    if (g.gtin && goodGtin(g.gtin)) for (const k of ['gtin', 'lot', 'serial', 'expires']) if (g[k] && !out[k]) { out[k] = g[k]; out.by[k] = 'code'; }
    if (!g.gtin && !out.gtin && goodGtin(s)) { out.gtin = s; out.by.gtin = 'code'; }
    // Older boxes split the number in two: one barcode for the product and one for the lot.
    const lone = /^(?:\(10\)|10)([A-Z0-9-]{3,20})$/i.exec(s);
    if (lone && !goodGtin(s) && !out.lot && codes.length > 1) { out.lot = lone[1]; out.by.lot = 'code'; }
  }
  for (const k of ['gtin', 'lot', 'expires']) if (!out[k] && words[k]) { out[k] = words[k]; out.by[k] = 'words'; }
  if (out.catalog) out.by.catalog = 'words';
  // The same lot in the code and in print is worth knowing about.
  out.agree = Boolean(out.by.lot === 'code' && words.lot && bare(words.lot) === bare(out.lot));
  return out;
}
// Letters and digits a camera mixes up.
const fold = (s) => bare(s).replace(/[IL]/g, '1').replace(/[OQD]/g, '0').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
const RANK = { pull: 0, check: 1, clear: 2 };

/** The answer for one box. Being wrong in the safe direction is fine here. Calling a recalled box clear is not. */
export function decide(label, idx, text = '') {
  const sure = (k) => label.by?.[k] === 'code' || label.by?.[k] === 'typed', lot = bare(label.lot || label.serial), cat = bare(label.catalog);
  const r = core(label.gtin) || cat ? match([{ ...label, maker: label.maker ?? text }], idx)[0] : { hits: [], verdict: 'blind' };
  const hits = [...r.hits], held = new Set(hits.map((h) => h.recall));
  const add = (h) => { if (!held.has(h.recall)) { held.add(h.recall); hits.push(h); } };
  // With no barcode, the maker is often missing. A product number and a lot on the same recall are enough without it.
  const byCat = cat.length >= 4 ? idx.byToken.get(cat) ?? [] : [], byLot = lot.length >= 5 ? idx.byToken.get(lot) ?? [] : [];
  for (const i of byCat) {
    if (byLot.includes(i)) add(judge(label, idx.recalls[i], 'catalog'));
    else add({ verdict: 'check', why: `The number ${label.catalog} is on a recall. Check that the maker and product match.`, quote: '', recall: idx.recalls[i], how: 'catalog' });
  }
  if (!core(label.gtin) || !hits.length) for (const i of byLot) if (lot.length >= 6) add({ verdict: 'check', why: `Lot ${label.lot || label.serial} is on this recall. Check that the product matches.`, quote: '', recall: idx.recalls[i], how: 'lot' });
  // A misread letter must not hide a recalled lot.
  if (lot && !sure('lot')) for (const h of hits) if (h.verdict !== 'pull') {
    const near = lots(h.recall.codes.toUpperCase()).find((c) => c !== lot && fold(c) === fold(lot));
    if (near) Object.assign(h, { verdict: 'check', why: `The lot reads as ${label.lot}. Lot ${near} is recalled and looks almost the same. Compare every letter.` });
  }
  hits.sort((a, b) => RANK[a.verdict] - RANK[b.verdict]);
  let verdict = hits.length ? hits[0].verdict : r.verdict, guess = false;
  if ((verdict === 'clear' && !sure('lot')) || (verdict === 'none' && !sure('gtin') && !sure('catalog') && !core(label.gtin))) { verdict = 'check'; guess = true; }
  return { verdict, hits, guess };
}
