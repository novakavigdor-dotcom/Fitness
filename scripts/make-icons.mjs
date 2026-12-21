// Renders the app icons (PNG) from the logo using the built-in Chromium.
// Run: npm run icons
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // needs Playwright installed
import { writeFileSync } from 'node:fs';

const logo = (scale) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5aa0ff"/><stop offset="1" stop-color="#1f6bff"/></linearGradient>
    <radialGradient id="bg" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#10203f"/><stop offset="1" stop-color="#07080a"/></radialGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g transform="translate(256 262) scale(${scale}) translate(-32 -34)" filter="url(#glow)">
    <path d="M20 28 V21 a12 12 0 0 1 24 0 V28" fill="none" stroke="url(#g)" stroke-width="6" stroke-linecap="round"/>
    <rect x="12" y="27" width="40" height="30" rx="10" fill="url(#g)"/>
    <path d="M24 46 L32 38 L40 46" fill="none" stroke="#07080a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;

const targets = [
  ['public/icon-512.png', 512, 5.2],
  ['public/icon-192.png', 192, 5.2],
  ['public/icon-maskable-512.png', 512, 3.9], // stays inside the safe zone
  ['public/apple-touch-icon.png', 180, 4.8],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, scale] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:#07080a">${logo(scale).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  writeFileSync(file, await page.screenshot({ type: 'png', omitBackground: false }));
  console.log('wrote', file);
}
await browser.close();
