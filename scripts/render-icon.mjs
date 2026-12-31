import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(resolve(root, "assets/icon.svg"));
const smallSource = readFileSync(resolve(root, "assets/icon-small.svg"));
const outDir = resolve(root, "apps/desktop/build");
const rendererDir = resolve(root, "apps/desktop/src/renderer");
const webIconsDir = resolve(rendererDir, "public/icons");
const MAC_ARTWORK_RATIO = 824 / 1024;
const MASKABLE_ARTWORK_RATIO = 0.8;
const ICON_BACKGROUND = "#1F1D18";
const SMALL_ARTWORK_MAX_SIZE = 16;
const SQUIRCLE_EXPONENT = 5;

const squirclePath = (size) => {
  const half = size / 2;
  const steps = 512;
  const points = [];
  for (let step = 0; step <= steps; step++) {
    const angle = (step / steps) * 2 * Math.PI;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = half * Math.sign(cos) * Math.abs(cos) ** (2 / SQUIRCLE_EXPONENT);
    const y = half * Math.sign(sin) * Math.abs(sin) ** (2 / SQUIRCLE_EXPONENT);
    points.push(`${(half + x).toFixed(2)} ${(half + y).toFixed(2)}`);
  }
  return `M${points.join("L")}Z`;
};

const squircleMask = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="${squirclePath(size)}" fill="#fff"/></svg>`);

const squircled = (size, artwork = source) =>
  sharp(artwork)
    .resize(size, size)
    .composite([{ input: squircleMask(size), blend: "dest-in" }])
    .png();

const write = async (size, file, artwork = size <= SMALL_ARTWORK_MAX_SIZE ? smallSource : source) => {
  await squircled(size, artwork).toFile(file);
};

const writeInset = async (size, ratio, file, background = { r: 0, g: 0, b: 0, alpha: 0 }) => {
  const artwork = Math.round(size * ratio);
  const inset = Math.round((size - artwork) / 2);
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: await squircled(artwork).toBuffer(), top: inset, left: inset }])
    .png()
    .toFile(file);
};

mkdirSync(resolve(outDir, "icons"), { recursive: true });
mkdirSync(resolve(rendererDir, "public"), { recursive: true });
mkdirSync(webIconsDir, { recursive: true });

await write(1024, resolve(outDir, "icon.png"));
await writeInset(1024, MAC_ARTWORK_RATIO, resolve(outDir, "icon-mac.png"));
for (const size of [16, 32, 48, 64, 128, 256, 512]) {
  await write(size, resolve(outDir, `icons/${size}x${size}.png`));
}
await write(512, resolve(rendererDir, "icon.png"));
await write(64, resolve(rendererDir, "public/favicon.png"), smallSource);

for (const size of [192, 512]) {
  await write(size, resolve(webIconsDir, `icon-${size}.png`));
  await writeInset(size, MASKABLE_ARTWORK_RATIO, resolve(webIconsDir, `maskable-${size}.png`), ICON_BACKGROUND);
}
await sharp(source)
  .resize(180, 180)
  .flatten({ background: ICON_BACKGROUND })
  .png()
  .toFile(resolve(webIconsDir, "apple-touch-icon.png"));

console.log("ícones em", outDir, "e", webIconsDir);
