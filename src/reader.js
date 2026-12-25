// The camera side: finds a barcode, and reads the print when there is none.
import { even, gray, ink, tilt } from './image.js';
import { combine } from './label.js';

const at = (p) => new URL(`../vendor/${p}`, import.meta.url).href;
const OPTS = { tryHarder: true, tryRotate: true, maxNumberOfSymbols: 6, textMode: 'Plain' };
let zx, ocr;
const barcodes = async (data) => {
  zx ??= ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => at(p) }, fireImmediately: true });
  await zx;
  return (await ZXingWASM.readBarcodes(data, OPTS)).filter((c) => c.isValid);
};
async function words(canvas) {
  ocr ??= (async () => {
    if (!globalThis.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = at('tesseract.js'); s.onload = ok; s.onerror = no; document.head.append(s); });
    const w = await Tesseract.createWorker('eng', 1, { workerPath: at('tesseract-worker.js'), corePath: at('tesseract-core-simd-lstm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    return w;
  })().catch((e) => { ocr = null; throw e; });
  return (await (await ocr).recognize(canvas)).data.text;
}
const board = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

/** Reads one photo. `say` gets a short note at each stage. */
export async function read(bitmap, say = () => {}) {
  const k = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height)), [big, bg] = board(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
  bg.drawImage(bitmap, 0, 0, big.width, big.height);
  say('Looking for a barcode');
  const first = await barcodes(bg.getImageData(0, 0, big.width, big.height));
  const spots = first.map((c) => ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((q) => [c.position[q].x / big.width, c.position[q].y / big.height]));
  let label = combine(first.map((c) => c.text), '');
  if (label.gtin && label.lot) return { label, text: '', spots };
  // No luck, so straighten the photo and even out its light. Then try the barcode once more and read the words.
  say('No clear barcode. Straightening the photo');
  await new Promise((r) => { setTimeout(r, 30); });
  const w = 1600, h = Math.round((big.height / big.width) * w), [small, sg] = board(w, h);
  sg.drawImage(big, 0, 0, w, h);
  const px = sg.getImageData(0, 0, w, h), flat = even(gray(px.data, w, h), w, h), deg = tilt(ink(flat), w, h);
  for (let i = 0, p = 0; i < flat.length; i++, p += 4) { px.data[p] = px.data[p + 1] = px.data[p + 2] = flat[i]; px.data[p + 3] = 255; }
  sg.putImageData(px, 0, 0);
  const a = (-deg * Math.PI) / 180, W = Math.ceil(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))), H = Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)));
  const turn = (scale) => { const [c, g] = board(W * scale, H * scale); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.setTransform(scale, 0, 0, scale, (W * scale) / 2, (H * scale) / 2); g.rotate(a); g.drawImage(small, -w / 2, -h / 2); return [c, g]; };
  const [twice, tg] = turn(2), codes = [...first, ...(await barcodes(tg.getImageData(0, 0, twice.width, twice.height)))].map((c) => c.text);
  label = combine(codes, '');
  if (label.gtin && label.lot) return { label, text: '', spots };
  say('Reading the print. The first time takes a few seconds');
  const text = await words(turn(1)[0]);
  return { label: combine(codes, text), text, spots };
}
