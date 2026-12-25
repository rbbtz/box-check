// Draws labels from real recall records and photographs them badly.
import bwipjs from "bwip-js/node";
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import vm from "vm";
import { goodGtin } from "../src/label.js";
import { index, match } from "../src/match.js";
export const ctx = { window: {} };
vm.createContext(ctx);
for (const n of [1, 2])
	vm.runInContext(
		readFileSync(new URL(`../data/recalls-${n}.js`, import.meta.url), "utf8"),
		ctx,
	);
export const R = ctx.window.RECALLS,
	idx = index(R);
export const list = [];
for (const r of R) {
	const m =
		/(?:UDI|GTIN|DI)\D{0,12}(\d{14}|\d{13}|\d{12})\D{1,20}LOT\D{0,14}?([A-Z0-9][A-Z0-9-]{4,14})/i.exec(
			r.codes,
		);
	if (!m || !goodGtin(m[1]) || !/\d/.test(m[2])) continue;
	const gtin = m[1].padStart(14, "0"),
		lot = m[2].toUpperCase();
	const ref =
		/(?:REF|CATALOG(?: NUMBER)?|MODEL(?: NUMBER)?)[:# ]+([A-Z0-9][A-Z0-9-]{3,15})/i.exec(
			r.product,
		)?.[1] ?? "";
	const okref = /\d/.test(ref) ? ref : "";
	const v = match([{ gtin, lot }], idx)[0].verdict;
	if (v === "pull") list.push({ r, gtin, lot, ref: okref });
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const wrap = (s, n) => {
	const o = [""];
	for (const w of s.split(/\s+/)) {
		if ((o.at(-1) + " " + w).length > n) o.push(w);
		else o[o.length - 1] = (o.at(-1) + " " + w).trim();
	}
	return o;
};
export async function draw({
	name,
	gtin,
	lot,
	ref,
	exp = "280630",
	kind = "datamatrix",
	code = true,
}) {
	const W = 1000,
		H = 620,
		parts = [];
	if (code) {
		const text = `(01)${gtin}(17)${exp}(10)${lot}`;
		const png = await bwipjs.toBuffer({
			bcid: kind === "linear" ? "gs1-128" : "gs1datamatrix",
			text,
			scale: kind === "linear" ? 2 : 5,
			...(kind === "linear" ? { height: 14 } : {}),
			paddingwidth: 6,
			paddingheight: 6,
			backgroundcolor: "FFFFFF",
		});
		const m = await sharp(png).metadata();
		const w = m.width;
		if (w > 950) throw new Error("wide " + w);
		parts.push({
			input: png,
			left: kind === "linear" ? W - w - 40 : W - m.width - 46,
			top: kind === "linear" ? 450 : 340,
		});
	}
	const lines = wrap(name, 38).slice(0, 3);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="22" fill="#fff"/><rect width="${W}" height="22" fill="#437742"/><g font-family="DejaVu Sans, Arial" fill="#1c241a">${lines.map((l, i) => `<text x="46" y="${90 + i * 46}" font-size="36" font-weight="700">${esc(l)}</text>`).join("")}<text x="46" y="250" font-size="24">Sample label, drawn for testing</text>${ref ? `<text x="46" y="312" font-size="38" font-weight="700">REF ${esc(ref)}</text>` : ""}<text x="46" y="366" font-size="38" font-weight="700">LOT ${esc(lot)}</text><text x="46" y="418" font-size="30">EXP 20${exp.slice(0, 2)}-${exp.slice(2, 4)}-${exp.slice(4)}</text>${kind !== "linear" || !code ? `<text x="46" y="560" font-size="24">(01)${gtin}(17)${exp}(10)${esc(lot)}</text>` : ""}</g></svg>`;
	return sharp(Buffer.from(svg)).composite(parts).png().toBuffer();
}
console.log(
	"usable recalled labels",
	list.length,
	new Set(list.map((x) => x.r.firm)).size,
	"firms",
);

const seen = {},
	S = [];
for (const x of list)
	if ((seen[x.r.firm] = (seen[x.r.firm] || 0) + 1) <= 2) S.push(x);
mkdirSync("lab", { recursive: true });
const meta = [];
for (const [i, x] of S.entries())
	for (const mode of ["square", "linear", "print"]) {
		writeFileSync(
			`lab/${i}_${mode}.png`,
			await draw({
				name: x.r.product.split(/[;:]/)[0].slice(0, 110),
				...x,
				kind: mode === "linear" ? "linear" : "datamatrix",
				code: mode !== "print",
			}),
		);
	}
writeFileSync(
	"lab/meta.json",
	JSON.stringify(
		S.map((x) => ({ gtin: x.gtin, lot: x.lot, ref: x.ref, id: x.r.id })),
	),
);
console.log(S.length, "labels drawn");
