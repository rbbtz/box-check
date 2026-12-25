# Box Check

**Is the box in your hand recalled?**

[Open the live page](https://rbbtz.github.io/box-check/)

![A photo of a medical label with its barcode outlined and the answer: stop, this lot is recalled](docs/screenshot.png)

## The problem

A device recall names lots, often hundreds of them in one paragraph. The person who can act on it is standing at a shelf with a box in one hand and a phone in the other.

My earlier project, [Recall Match](https://github.com/rbbtz/recall-match), checks a spreadsheet. This one checks what is in your hand.

## Who it is for

**Primary user:** a nurse or supply technician at the shelf.

**Job to be done:** tell me in seconds if I can use this box, and never tell me yes by mistake.

## What it does

1. Looks for a barcode, which carries its own error check.
2. If there is none, it straightens the photo, evens out the light and reads the print.
3. Checks the product number and lot against 2026 FDA device recalls that were still open on December 23.
4. Shows the line of the recall that matched, with a link to the FDA record.

Everything runs in the browser. The photo never leaves the phone.

## How I tested it

I drew labels for 101 real recalls and photographed each one nine ways with a program: tilted, at an angle, blurred, grainy and dark, with a square barcode, a striped one or none. Every box was recalled, so the only safe answers are "stop", "look closer" and "I cannot read this".

| 909 photos | |
|---|---|
| Stop | 737 |
| Look closer | 155 |
| Could not read | 17 |
| **Called safe or not listed** | **0** |

I also changed one digit in the lot of 339 recalled boxes, as if from a barcode. It cleared 321 of them and asked for a closer look at 15. It said stop for 3.

## Decisions worth explaining

- **Print can never clear a box.** A camera reads 25I23009 as 25123009. Only a barcode or a person typing can clear one.
- **Look-alike letters are checked.** If a recalled lot differs only by I and 1, or O and 0, the page says so.
- **Two weak matches count as a strong one.** A short product number could belong to any maker. The same number with a lot from the same recall could not.
- **The first version was wrong.** It called a recalled box "not on the list" when it had only read the print. The test found that, and the rules changed.

## What it cannot tell you

- That a box is safe. Older recalls are not in the file.
- How it does on real boxes. Mine were drawn, so nothing was crumpled, shiny or curved.
- What to do for a patient. This is a study and not a medical device.

## Design

The whole page turns the color of the answer, so it can be read from arm's length. The colors come from one set in _A Dictionary of Color Combinations_, which Sanzo Wada began in the 1930s. Every project of mine uses the same set. The typeface is Google Sans Flex, under the SIL Open Font License.

## Run it

```
python3 -m http.server
npm test
```

The trial needs a few packages: `npm i bwip-js sharp zxing-wasm tesseract.js @tesseract.js-data/eng` and `pip install opencv-python`. Then run `scripts/draw.mjs`, `scripts/photograph.py` and `scripts/try.mjs 0 101`.

## Built with

[zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT) for barcodes, [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0) for print, and recalls from [openFDA](https://open.fda.gov/apis/device/enforcement/). MIT license.
