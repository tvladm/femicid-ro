/**
 * Draws the picture shown when the site is shared (public/share.jpg)
 * and public/favicon.ico, from the map, the colours and the fonts of the site.
 * It needs the site running, because the fonts are served by it:
 *
 *   npm run dev
 *   npm run share:image            (or: npm run share:image -- http://localhost:3005)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const site = process.argv[2] ?? "http://localhost:3000";
const map = JSON.parse(readFileSync("src/data/geography/romania-map.generated.json", "utf8"));

/** As on the homepage: Ilfov without its hole, and a circle for Bucharest. */
function shape({ code, d, bounds: [x0, y0, x1, y1] }) {
  if (code === "IF") return `M${d.split("M").sort((a, b) => b.length - a.length)[0]}`;
  if (code !== "B") return d;
  const r = 15.4;
  return `M${(x0 + x1) / 2 - r},${(y0 + y1) / 2}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
}
const counties = [...map.counties.filter((c) => c.code !== "B"), ...map.counties.filter((c) => c.code === "B")];

const picture = `
  <div style="position:fixed;inset:0;overflow:hidden;background:#fefcfd;color:#341c26">
    <div style="position:absolute;inset:0;background:radial-gradient(ellipse 760px 560px at 1010px 120px,#ffdfeb 0%,#ffeef5 52%,rgb(255 241 246 / 0) 100%)"></div>
    <svg viewBox="0 0 ${map.width} ${map.height}" style="position:absolute;left:566px;top:118px;width:590px">
      ${counties.map((c) => `<path d="${shape(c)}" fill="#f9b3ca" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>`).join("")}
    </svg>
    <div style="position:absolute;left:72px;top:64px;font:700 40px/1 var(--font-lora);letter-spacing:-.05em">femicid<span style="color:#b71957">.ro</span></div>
    <div style="position:absolute;left:72px;top:232px;font:400 82px/1.08 var(--font-lora);letter-spacing:-.035em">Femicidul<br>în România</div>
    <div style="position:absolute;left:74px;top:446px;width:440px;font:400 28px/1.42 var(--font-dm-sans);color:#66535c">Harta cazurilor documentate din surse publice</div>
  </div>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(site);
  await page.evaluate((html) => void (document.body.innerHTML = html), picture);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "public/share.jpg", type: "jpeg", quality: 92 });

  const icon = readFileSync("src/app/icon.svg", "utf8");
  const images = [];
  for (const size of [16, 32, 48]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${icon}`);
    images.push({ size, png: await page.screenshot({ type: "png", omitBackground: true }) });
  }
  writeFileSync("public/favicon.ico", ico(images));
} finally {
  await browser.close();
}

/** An .ico file is a short table of contents followed by the PNG files. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(({ png }) => png)]);
}
