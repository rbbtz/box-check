import { idx } from "./recalled.mjs";
import sharp from "sharp";
import { readBarcodes, prepareZXingModule } from "zxing-wasm/reader";
import { readFileSync, writeFileSync } from "fs";
import { createWorker } from "tesseract.js";
import { combine, decide } from "../src/label.js";
import { even, gray, ink, tilt } from "../src/image.js";
import { bare } from "../src/match.js";
await prepareZXingModule({
	overrides: {
		wasmBinary: readFileSync(
			"node_modules/zxing-wasm/dist/reader/zxing_reader.wasm",
		).buffer,
	},
	fireImmediately: true,
});
const w = await createWorker("eng", 1, {
	langPath: "node_modules/@tesseract.js-data/eng/4.0.0_best_int",
	cacheMethod: "none",
});
await w.setParameters({ tessedit_pageseg_mode: "11" });
const Z = {
		tryHarder: true,
		tryRotate: true,
		maxNumberOfSymbols: 6,
		textMode: "Plain",
	},
	scan = async (b) =>
		(await readBarcodes(new Uint8Array(b), Z))
			.filter((c) => c.isValid)
			.map((c) => c.text);
async function straight(img) {
	const { data, info } = await sharp(img)
		.resize({ width: 1600 })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width: W, height: H } = info,
		e = even(gray(data, W, H), W, H),
		a = tilt(ink(e), W, H);
	return [
		await sharp(Buffer.from(e), { raw: { width: W, height: H, channels: 1 } })
			.rotate(-a, { background: "#fff" })
			.png()
			.toBuffer(),
		a,
	];
}
const M = JSON.parse(readFileSync("lab/meta.json")),
	[from, to] = [+process.argv[2], +process.argv[3]],
	out = [];
for (const lv of ["easy", "hard", "worst"])
	for (const mode of ["square", "linear", "print"])
		for (let i = from; i < Math.min(to, M.length); i++) {
			if (mode === "print" && i % (+process.env.P || 1)) continue;
			const x = M[i],
				img = readFileSync(`shot/${i}_${mode}_${lv}.jpg`);
			let codes = await scan(img),
				text = "",
				a = 0,
				first = codes.length > 0;
			if (!first) {
				const [s, q] = await straight(img);
				a = q;
				codes = await scan(await sharp(s).resize({ width: 3200 }).toBuffer());
				if (!combine(codes, "").lot) text = (await w.recognize(s)).data.text;
			}
			const l = combine(codes, text),
				d = decide(l, idx, text);
			out.push({
				lv,
				mode,
				i,
				v: d.verdict,
				code: codes.length > 0,
				gtin: l.gtin === x.gtin,
				ref: !!x.ref && bare(l.catalog) === bare(x.ref),
				lot: bare(l.lot) === bare(x.lot),
				wrong: !!l.lot && bare(l.lot) !== bare(x.lot),
			});
			if (process.env.V && d.verdict !== "pull")
				console.log(
					lv,
					mode,
					i,
					d.verdict,
					x.gtin,
					x.lot,
					x.ref,
					JSON.stringify(l),
					a,
					text.replace(/\s+/g, " ").slice(0, 200),
				);
		}
writeFileSync(`out_${from}.json`, JSON.stringify(out));
await w.terminate();
const G = {};
for (const o of out) {
	const g = (G[o.lv + " " + o.mode] ??= {
		n: 0,
		code: 0,
		gtin: 0,
		ref: 0,
		lot: 0,
		wrong: 0,
	});
	g.n++;
	for (const k of ["code", "gtin", "ref", "lot", "wrong"]) g[k] += o[k];
	g[o.v] = (g[o.v] || 0) + 1;
}
for (const k in G) console.log(k, JSON.stringify(G[k]));
