#!/usr/bin/env node
/**
 * Draws the placeholder pictures of the site:
 *   public/images/categories/<name>.webp   the 8 home page category tiles (1000 x 750)
 *   public/images/empty/<name>.webp        the three empty-state pictures (720 x 480): no-data, service-unavailable, not-found
 *   public/images/app/phone.webp           the phone on the /app page (360 x 720, transparent corners)
 * (The hero photo public/images/hero/karachi-night.webp is NOT drawn: the home hero has its own CSS background.)
 * They are flat, original illustrations in the brand colours (near black, one lime accent, greys), made of plain shapes.
 * Replace any file with a real photo or your own artwork later (same name, .webp); nothing else has to change.
 *
 * Run:   node scripts/generate-category-images.mjs
 * Needs: sharp (already a dependency of this project).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const L = "#C3FF01"; // lime
const W = "#F2F2EE"; // white
const G1 = "#474743"; // border grey
const G2 = "#8D8D87"; // muted grey
const D = "#0C1010"; // near black
const S1 = "#1b1d1d"; // surface
const S2 = "#262828";
const A = "#FFB020"; // warning amber (sensitive tile only)

function frame(inner) {
  let grid = "";
  for (let x = 0; x <= 1000; x += 50) grid += `<path d="M${x} 0V750" />`;
  for (let y = 0; y <= 750; y += 50) grid += `<path d="M0 ${y}H1000" />`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 750" width="1000" height="750">
<rect width="1000" height="750" fill="#141414"/>
<g stroke="#202222" stroke-width="2" fill="none">${grid}</g>
${inner}
</svg>`;
}

const stroke = (c, w = 8) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const art = {
  /* Manhole cover with water coming up around it */
  sewerage: () => {
    let slots = "";
    for (let i = -4; i <= 4; i++) slots += `<rect x="${500 - 170}" y="${375 + i * 36 - 9}" width="340" height="18" rx="9" fill="${D}"/>`;
    return `
<ellipse cx="500" cy="600" rx="330" ry="62" ${stroke(L, 6)} opacity="0.35"/>
<ellipse cx="500" cy="600" rx="250" ry="44" ${stroke(L, 6)} opacity="0.6"/>
<ellipse cx="500" cy="600" rx="170" ry="28" ${stroke(L, 6)}/>
<circle cx="500" cy="365" r="235" fill="${S2}" stroke="${G1}" stroke-width="10"/>
<circle cx="500" cy="365" r="200" fill="${S1}" stroke="${L}" stroke-width="7"/>
<clipPath id="c"><circle cx="500" cy="365" r="172"/></clipPath>
<g clip-path="url(#c)">${slots.replace(/y="(\d+)"/g, (m, y) => `y="${+y - 10}"`)}</g>
<circle cx="500" cy="365" r="172" ${stroke(G1, 4)}/>
<path d="M500 108 q-26 40 0 62 q26 -22 0 -62z" fill="${L}"/>
<circle cx="330" cy="150" r="9" fill="${L}"/><circle cx="690" cy="170" r="12" fill="${L}"/><circle cx="745" cy="260" r="7" fill="${L}"/><circle cx="262" cy="250" r="7" fill="${L}"/>`;
  },

  /* Road in perspective with a pothole */
  road: () => `
<rect x="0" y="260" width="1000" height="490" fill="${S1}"/>
<g fill="${S2}"><rect x="40" y="190" width="70" height="70"/><rect x="130" y="150" width="60" height="110"/><rect x="215" y="200" width="80" height="60"/><rect x="690" y="170" width="70" height="90"/><rect x="780" y="205" width="90" height="55"/><rect x="890" y="140" width="64" height="120"/></g>
<path d="M0 260H1000" ${stroke(G1, 4)}/>
<path d="M170 750 L455 260 L545 260 L830 750 Z" fill="#111313" stroke="${G2}" stroke-width="6" stroke-linejoin="round"/>
<g fill="${L}"><path d="M492 270h16l5 34h-26z"/><path d="M487 336h26l8 56h-42z"/><path d="M480 440h40l14 90h-68z"/><path d="M468 585h64l22 100h-108z" opacity="0.9"/></g>
<ellipse cx="405" cy="560" rx="82" ry="30" fill="${D}" stroke="${W}" stroke-width="6"/>
<ellipse cx="405" cy="565" rx="52" ry="17" fill="#000"/>
<path d="M330 542l-40 -22M345 530l-18 -44M470 546l30 -14" ${stroke(L, 5)}/>`,

  /* Three bins, the middle one overflowing */
  garbage: () => {
    const bin = (x, h, lid) => `<g>
<rect x="${x - 70}" y="${600 - h}" width="140" height="${h}" rx="10" fill="${S2}" stroke="${G2}" stroke-width="7"/>
<path d="M${x - 40} ${620 - h}V${585}M${x} ${620 - h}V${585}M${x + 40} ${620 - h}V${585}" ${stroke(G1, 6)}/>
<rect x="${x - 86}" y="${600 - h - 26}" width="172" height="26" rx="8" fill="${lid}"/></g>`;
    return `
<path d="M80 612H920" ${stroke(G1, 6)}/>
${bin(250, 250, G1)}${bin(500, 290, L)}${bin(750, 230, G1)}
<circle cx="450" cy="262" r="46" fill="${S2}" stroke="${W}" stroke-width="6"/><circle cx="535" cy="244" r="38" fill="${S2}" stroke="${G2}" stroke-width="6"/>
<path d="M415 262q35 -26 70 0M500 244q30 -22 60 0" ${stroke(W, 4)}/>
<path d="M590 640l40 -22l14 44z" fill="none" stroke="${L}" stroke-width="6" stroke-linejoin="round"/>
<path d="M330 650l36 14l-12 30z" fill="none" stroke="${G2}" stroke-width="6" stroke-linejoin="round"/>
<circle cx="680" cy="660" r="16" ${stroke(G2, 6)}/><circle cx="395" cy="690" r="11" ${stroke(L, 5)}/>
<g fill="${W}"><circle cx="480" cy="170" r="5"/><circle cx="545" cy="150" r="5"/><circle cx="515" cy="196" r="4"/></g>`;
  },

  /* Pipe with a valve and a big drop */
  water: () => `
<path d="M0 330H260" ${stroke(G2, 30)}/>
<path d="M0 330H260" ${stroke(S1, 14)}/>
<rect x="250" y="292" width="40" height="76" rx="8" fill="${G1}"/>
<path d="M290 330H430q50 0 50 50" ${stroke(G2, 30)}/>
<path d="M290 330H430q50 0 50 50" ${stroke(S1, 14)}/>
<rect x="320" y="230" width="20" height="62" fill="${G1}"/><rect x="288" y="212" width="84" height="22" rx="8" fill="${L}"/>
<path d="M480 380v60" ${stroke(G2, 30)}/><path d="M480 380v60" ${stroke(S1, 14)}/>
<path d="M480 470 C 400 565 400 640 480 640 C 560 640 560 565 480 470 Z" fill="${L}"/>
<path d="M444 590q4 30 30 38" ${stroke(D, 8)} opacity="0.55"/>
<path d="M630 470c-22 34 -22 56 0 56s22 -22 0 -56z" fill="none" stroke="${L}" stroke-width="6"/>
<path d="M730 560c-16 26 -16 42 0 42s16 -16 0 -42z" fill="none" stroke="${G2}" stroke-width="6"/>
<path d="M300 690q50 -28 100 0t100 0t100 0t100 0" ${stroke(G2, 6)}/>`,

  /* Pole with wires and a bolt */
  electricity: () => `
<path d="M0 600H1000" ${stroke(G1, 6)}/>
<rect x="470" y="150" width="30" height="450" fill="${S2}" stroke="${G2}" stroke-width="6"/>
<rect x="340" y="196" width="290" height="22" rx="6" fill="${G1}"/><rect x="390" y="270" width="190" height="18" rx="6" fill="${G1}"/>
<path d="M0 238 Q 170 330 350 207 M350 207 Q 500 120 650 207 M650 207 Q 830 330 1000 238" ${stroke(G2, 6)}/>
<path d="M0 300 Q 190 400 400 279 M400 279 Q 490 235 580 279 M580 279 Q 800 400 1000 300" ${stroke(G2, 6)}/>
<g fill="${L}"><circle cx="350" cy="207" r="12"/><circle cx="485" cy="207" r="12"/><circle cx="620" cy="207" r="12"/><circle cx="400" cy="279" r="12"/><circle cx="580" cy="279" r="12"/></g>
<path d="M730 360 L640 520 H705 L670 640 L790 470 H722 Z" fill="${L}"/>
<path d="M230 470l-34 54h26l-14 48l50 -64h-28z" fill="none" stroke="${G2}" stroke-width="6" stroke-linejoin="round"/>`,

  /* Burner with a flame */
  gas: () => `
<path d="M80 640H920" ${stroke(G1, 6)}/>
<rect x="330" y="560" width="340" height="80" rx="14" fill="${S2}" stroke="${G2}" stroke-width="7"/>
<rect x="420" y="520" width="160" height="44" rx="10" fill="${G1}"/>
<g fill="${S2}" stroke="${G1}" stroke-width="5"><circle cx="395" cy="600" r="11"/><circle cx="605" cy="600" r="11"/></g>
<path d="M500 90 C 590 200 660 280 640 390 C 625 475 560 520 500 520 C 440 520 375 475 360 390 C 340 280 430 220 500 90 Z" fill="${L}"/>
<path d="M500 280 C 545 340 580 380 570 435 C 562 485 530 505 500 505 C 470 505 438 485 430 435 C 420 380 465 345 500 280 Z" fill="${D}"/>
<path d="M500 390 C 522 420 536 440 530 468 C 524 492 512 500 500 500 C 488 500 476 492 470 468 C 464 440 478 420 500 390 Z" fill="${L}"/>
<path d="M250 300q-20 30 0 56q20 -26 0 -56zM770 250q-16 24 0 44q16 -20 0 -44z" fill="none" stroke="${G2}" stroke-width="6" stroke-linejoin="round"/>`,

  /* Street lamp with a cone of light */
  streetlight: () => `
<path d="M0 640H1000" ${stroke(G1, 6)}/>
<path d="M455 190 L255 640 H745 L545 190 Z" fill="${L}" opacity="0.16"/>
<path d="M455 190 L255 640M545 190 L745 640" ${stroke(L, 4)} opacity="0.7"/>
<ellipse cx="500" cy="640" rx="245" ry="22" ${stroke(L, 5)} opacity="0.7"/>
<path d="M330 640V220q0 -70 70 -70H470" ${stroke(G2, 22)}/>
<path d="M330 640V220q0 -70 70 -70H470" ${stroke(S1, 8)}/>
<rect x="296" y="600" width="68" height="40" rx="6" fill="${G1}"/>
<path d="M440 150h120l-24 46H464z" fill="${S2}" stroke="${G2}" stroke-width="6" stroke-linejoin="round"/>
<rect x="470" y="190" width="60" height="16" rx="8" fill="${L}"/>
<g fill="${W}"><circle cx="150" cy="140" r="5"/><circle cx="820" cy="120" r="6"/><circle cx="880" cy="230" r="4"/><circle cx="90" cy="300" r="4"/></g>
<circle cx="800" cy="170" r="0" fill="none"/>`,

  /* Shield with an exclamation mark and a warning band */
  sensitive: () => {
    let stripes = "";
    for (let x = -60; x < 1060; x += 70) stripes += `<path d="M${x} 700 L${x + 40} 640 H${x + 75} L${x + 35} 700 Z" fill="${A}"/>`;
    return `
<clipPath id="b"><rect x="0" y="640" width="1000" height="60"/></clipPath>
<rect x="0" y="640" width="1000" height="60" fill="#1b1d1d"/>
<g clip-path="url(#b)">${stripes}</g>
<path d="M500 90 L730 170 V360 C730 500 630 580 500 620 C370 580 270 500 270 360 V170 Z" fill="${S1}" stroke="${A}" stroke-width="14" stroke-linejoin="round"/>
<path d="M500 140 L690 205 V360 C690 470 610 538 500 574 C390 538 310 470 310 360 V205 Z" ${stroke(G1, 5)}/>
<rect x="476" y="230" width="48" height="190" rx="18" fill="${A}"/><circle cx="500" cy="486" r="28" fill="${A}"/>
<g ${stroke(G2, 5)}><path d="M170 330h40M150 380h60M790 330h40M790 380h60"/></g>`;
  },
};

/* ---------- Empty-state pictures: a self-contained dark card, so they read on every theme ---------- */
function card(w, h, inner) {
  let grid = "";
  for (let x = 0; x <= w; x += 40) grid += `<path d="M${x} 0V${h}" />`;
  for (let y = 0; y <= h; y += 40) grid += `<path d="M0 ${y}H${w}" />`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<clipPath id="r"><rect width="${w}" height="${h}" rx="28"/></clipPath>
<g clip-path="url(#r)"><rect width="${w}" height="${h}" fill="#141414"/><g stroke="#202222" stroke-width="2" fill="none">${grid}</g>${inner}</g>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="27" fill="none" stroke="${G1}" stroke-width="2"/>
</svg>`;
}
const empty = {
  /* A list with nothing on it and a magnifier */
  "no-data": () => `
<rect x="190" y="90" width="280" height="300" rx="18" fill="${S1}" stroke="${G2}" stroke-width="6"/>
<rect x="260" y="70" width="140" height="40" rx="12" fill="${G1}"/>
<path d="M230 170h200M230 220h200M230 270h130" ${stroke(G1, 10)}/>
<circle cx="470" cy="300" r="62" fill="#141414" stroke="${L}" stroke-width="12"/>
<path d="M514 346l62 62" ${stroke(L, 16)}/>
<path d="M450 300h40" ${stroke(L, 8)}/>`,
  /* A plug and a socket that are not connected */
  "service-unavailable": () => `
<rect x="80" y="205" width="170" height="70" rx="14" fill="${S1}" stroke="${G2}" stroke-width="6"/>
<path d="M0 240H80" ${stroke(G2, 12)}/>
<path d="M250 225h40M250 255h40" ${stroke(G2, 10)}/>
<rect x="430" y="205" width="170" height="70" rx="14" fill="${S1}" stroke="${G2}" stroke-width="6"/>
<path d="M600 240H720" ${stroke(G2, 12)}/>
<path d="M430 225h-40M430 255h-40" ${stroke(L, 10)}/>
<path d="M340 150l-24 56h34l-24 56" ${stroke(L, 8)}/>
<path d="M300 130l-14 -24M380 140l16 -26M330 330l-10 30M360 332l14 24" ${stroke(G2, 6)}/>`,
  /* A map pin with a question mark */
  "not-found": () => `
<ellipse cx="360" cy="390" rx="120" ry="20" ${stroke(G1, 6)}/>
<path d="M360 360C300 290 250 250 250 190a110 110 0 0 1 220 0c0 60-50 100-110 170z" fill="${S1}" stroke="${L}" stroke-width="10" stroke-linejoin="round"/>
<path d="M326 176a34 34 0 1 1 48 31q-14 9-14 26" ${stroke(L, 12)}/>
<circle cx="360" cy="262" r="8" fill="${L}"/>
<path d="M110 160h60M550 240h60M130 300h40" ${stroke(G1, 8)}/>`,
};
const emptyDir = path.join(process.cwd(), "public", "images", "empty");
await mkdir(emptyDir, { recursive: true });
for (const [name, draw] of Object.entries(empty)) {
  const buf = await sharp(Buffer.from(card(720, 480, draw())), { density: 144 }).resize(720, 480).webp({ quality: 84 }).toBuffer();
  await writeFile(path.join(emptyDir, `${name}.webp`), buf);
  console.log(`empty/${name}.webp  ${(buf.length / 1024).toFixed(1)} KB`);
}

/* ---------- Phone for the /app page ---------- */
const phone = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 720" width="360" height="720">
<rect x="20" y="10" width="320" height="700" rx="48" fill="#0C1010" stroke="${G2}" stroke-width="6"/>
<rect x="34" y="24" width="292" height="672" rx="36" fill="#141414"/>
<rect x="140" y="38" width="80" height="18" rx="9" fill="#0C1010"/>
<rect x="56" y="84" width="150" height="14" rx="7" fill="${W}"/><rect x="56" y="110" width="100" height="10" rx="5" fill="${G1}"/>
<rect x="56" y="150" width="248" height="190" rx="14" fill="${S1}" stroke="${G1}" stroke-width="3"/>
<g stroke="#262828" stroke-width="2"><path d="M56 197H304M56 245H304M56 293H304M118 150V340M180 150V340M242 150V340"/></g>
<path d="M56 320 C 120 300 160 250 304 190" ${stroke(G2, 5)}/>
<circle cx="150" cy="262" r="9" fill="${L}"/><circle cx="226" cy="214" r="9" fill="${A}"/><circle cx="104" cy="204" r="7" fill="${W}"/>
<rect x="56" y="364" width="248" height="62" rx="14" fill="${S1}" stroke="${G1}" stroke-width="3"/>
<rect x="72" y="380" width="30" height="30" rx="6" fill="${G1}"/><rect x="116" y="384" width="120" height="9" rx="4" fill="${G2}"/><rect x="116" y="402" width="80" height="8" rx="4" fill="${G1}"/>
<rect x="56" y="442" width="248" height="62" rx="14" fill="${S1}" stroke="${G1}" stroke-width="3"/>
<rect x="72" y="458" width="30" height="30" rx="6" fill="${G1}"/><rect x="116" y="462" width="100" height="9" rx="4" fill="${G2}"/><rect x="116" y="480" width="130" height="8" rx="4" fill="${G1}"/>
<rect x="34" y="590" width="292" height="106" rx="0" fill="#0C1010"/>
<circle cx="180" cy="590" r="34" fill="${L}"/><path d="M180 574v32M164 590h32" ${stroke(D, 7)}/>
<g ${stroke(G2, 5)}><path d="M82 620h22M82 634h14M256 620h22M256 634h14"/></g>
</svg>`;
const appDir = path.join(process.cwd(), "public", "images", "app");
await mkdir(appDir, { recursive: true });
{
  const buf = await sharp(Buffer.from(phone), { density: 144 }).resize(360, 720).webp({ quality: 86, alphaQuality: 100 }).toBuffer();
  await writeFile(path.join(appDir, "phone.webp"), buf);
  console.log(`app/phone.webp  ${(buf.length / 1024).toFixed(1)} KB`);
}

const out = path.join(process.cwd(), "public", "images", "categories");
await mkdir(out, { recursive: true });
for (const [name, draw] of Object.entries(art)) {
  const buf = await sharp(Buffer.from(frame(draw())), { density: 144 }).resize(1000, 750).webp({ quality: 84 }).toBuffer();
  await writeFile(path.join(out, `${name}.webp`), buf);
  console.log(`${name}.webp  ${(buf.length / 1024).toFixed(1)} KB`);
}
