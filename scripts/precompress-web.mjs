import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const root = resolve(process.argv[2] ?? resolve(import.meta.dirname, "../apps/desktop/out/web"));
const COMPRESSIBLE = /\.(wasm|js|mjs|css|json|svg|webmanifest|txt)$/;
const MIN_BYTES = 1024;
const WORTH_IT = 0.9;

const walk = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])));
  return files.flat();
};

const brotli = (bytes) =>
  brotliCompressSync(bytes, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
    },
  });

let before = 0;
let after = 0;
for (const file of await walk(root)) {
  if (!COMPRESSIBLE.test(file)) continue;
  if ((await stat(file)).size < MIN_BYTES) continue;
  const bytes = await readFile(file);
  const variants = [
    { suffix: ".br", body: brotli(bytes) },
    { suffix: ".gz", body: gzipSync(bytes, { level: 9 }) },
  ];
  for (const { suffix, body } of variants) {
    if (body.length > bytes.length * WORTH_IT) continue;
    await writeFile(`${file}${suffix}`, body);
  }
  before += bytes.length;
  after += Math.min(bytes.length, variants[0].body.length);
}
console.log(`comprimido ${root}: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB em brotli`);
