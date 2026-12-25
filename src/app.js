import { $, el, plural } from './kit.js';
import { decide, goodGtin } from './label.js';
import { index } from './match.js';
import { read } from './reader.js';

const IDX = index(window.RECALLS), FIELDS = ['gtin', 'lot', 'catalog', 'maker'];
const SAMPLES = await (await fetch('photos/samples.json')).json(), TEST = await (await fetch('data/test.json')).json();
const SAY = {
  pull: ['Stop. This lot is recalled.', 'Set the box aside and follow the notice.'],
  check: ['Look closer before you use it.', 'Something matches, but not enough to be certain either way.'],
  clear: ['This lot is not on the recall.', 'The product was recalled, but for other lots.'],
  none: ['Not on this list.', 'No open 2026 recall names this product. That does not prove it is safe.'],
  blind: ['I cannot read this one.', 'Try again in better light, closer and flat. Or type the numbers in.'],
};
const SRC = { code: 'from the barcode', words: 'from the print', typed: 'typed by you' }, TAG = { pull: 'Recalled', check: 'Check by hand', clear: 'Other lots only' }, LEVEL = { 'Class I': 'could cause serious harm or death', 'Class II': 'could cause temporary or reversible harm', 'Class III': 'not likely to cause harm' };
const SHORT = { pull: 'Recalled', check: 'Look closer', clear: 'Lot not recalled', none: 'Not listed', blind: 'Not readable' };
let now = { by: {} }, words = '';

function answer(d) {
  const [head, sub] = SAY[d.verdict];
  $('stage').dataset.v = d.verdict;
  $('headline').textContent = head;
  $('lede').textContent = d.guess ? 'I read this from the print, not from a barcode. Print can be misread, so I will not clear a box on it. Compare the numbers below.' : sub;
  const shown = d.hits.slice(0, 6);
  $('found').replaceChildren(el('h2', { text: shown.length ? plural(d.hits.length, 'recall names', 'recalls name') + ' this box' : 'No recall to show' }), ...(shown.length ? [] : [el('p', { text: `It searched ${window.RECALLS.length.toLocaleString('en-US')} device recalls.` })]), el('ul', { class: 'hits' }, ...shown.map((h) => el('li', { class: h.verdict }, el('div', {}, el('span', { class: 'tag', text: TAG[h.verdict] }), el('h3', { text: h.recall.product.length > 150 ? `${h.recall.product.slice(0, 150)} …` : h.recall.product }), el('p', { text: h.why }), el('p', { class: 'note', text: `${h.recall.firm}. ${h.recall.cls}, ${LEVEL[h.recall.cls] ?? 'not graded'}.` })), el('div', {}, h.quote ? el('q', { text: h.quote }) : null, el('p', { text: `Why: ${h.recall.reason}` }), el('p', {}, el('a', { href: `https://api.fda.gov/device/enforcement.json?search=recall_number:%22${h.recall.id}%22`, text: `FDA record ${h.recall.id}` })))))));
}
function fill(label) {
  for (const k of FIELDS) { $(k).value = label[k] ?? ''; $(`${k}_src`).textContent = label[k] ? SRC[label.by[k]] ?? '' : ''; }
  const code = label.by.gtin === 'code' || label.by.lot === 'code', any = FIELDS.some((k) => label[k]);
  $('how').textContent = !any ? 'Nothing it could be sure of.' : code ? 'These came from the barcode, which checks itself for errors.' : 'No barcode was clear enough, so these came from the print. Compare them with the box.';
}
let run = 0;
async function look(src, name, mirror) {
  const me = ++run, img = $('photo');
  $('stage').dataset.v = ''; delete $('busy').dataset.done; for (const id of ['read', 'found']) $(id).hidden = false; $('marks').replaceChildren(); $('busy').hidden = false; $('busy').textContent = 'Opening the photo';
  for (const b of $('samples').children) b.setAttribute('aria-pressed', b.dataset.f === mirror);
  img.src = src; img.alt = name;
  try {
    await img.decode();
    const r = await read(img, (t) => { if (me === run) $('busy').textContent = t; });
    if (me !== run) return;
    now = r.label; words = r.text;
    const W = img.naturalWidth, H = img.naturalHeight;
    $('marks').setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (const s of r.spots) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); p.setAttribute('points', s.map(([x, y]) => `${x * W},${y * H}`).join(' ')); $('marks').append(p); }
    fill(now); answer(decide(now, IDX, words));
  } catch (e) {
    if (me !== run) return;
    now = { by: {} }; fill(now); answer({ verdict: 'blind', hits: [] });
    $('lede').textContent = 'That file did not open as a photo. Try a JPEG or PNG, or type the numbers in.';
    console.warn(e);
  } finally { if (me === run) { $('busy').dataset.done = ''; $('busy').textContent = SHORT[$('stage').dataset.v]; } }
}
for (const id of ['camera', 'pick']) $(id).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) { look(URL.createObjectURL(f), 'Your photo', ''); $('headline').scrollIntoView({ block: 'center' }); } e.target.value = ''; });
$('samples').append(...SAMPLES.map((s) => el('button', { type: 'button', 'data-f': s.file, 'aria-pressed': 'false', 'aria-label': s.name, title: s.name, onclick: () => look(`photos/${s.file}`, s.name, s.file) }, el('img', { src: `photos/${s.file}`, alt: '', loading: 'lazy', width: 340, height: 250 }))));
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const next = { by: {} };
  for (const k of FIELDS) { next[k] = $(k).value.trim(); if (next[k]) next.by[k] = next[k] === (now[k] ?? '') ? now.by[k] ?? 'typed' : 'typed'; }
  if (next.gtin && !goodGtin(next.gtin)) { $('how').textContent = 'That product number has a wrong digit. Its last digit is a check on the others, and it does not fit.'; return; }
  // Pressing the button is a person agreeing with the numbers, so they count as typed.
  for (const k of FIELDS) if (next[k] && next.by[k] === 'words') next.by[k] = 'typed';
  now = next; fill(now); $('how').textContent = 'Checked with the numbers you confirmed.'; $('found').hidden = false; answer(decide(now, IDX, words)); $('headline').scrollIntoView({ block: 'center' });
});
$('testhead').textContent = `${TEST.missed} of ${TEST.photos} recalled boxes slipped through`;
$('testsay').textContent = `I drew labels for ${TEST.labels} real recalls and photographed each one nine ways: with a square barcode, a striped barcode or none, in good, poor and bad light. Every box was recalled. A slip is any answer except stop or look closer.`;
$('table').append(el('thead', {}, el('tr', {}, ...['Photo', 'Stop', 'Look closer', 'Could not read', 'Slipped through'].map((t) => el('th', { scope: 'col', text: t })))), el('tbody', {}, ...TEST.rows.map((r) => el('tr', {}, el('th', { scope: 'row', text: r.name }), ...[r.pull, r.check, r.blind, r.missed].map((n) => el('td', { text: String(n) }))))));
$('photo').src = `photos/${SAMPLES[0].file}`;
$('type').addEventListener('click', () => { for (const id of ['read', 'found']) $(id).hidden = id === 'found'; $('gtin').focus(); });
