import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const TARGET = resolve(root, "apps/desktop/src/renderer/public/deepfilternet3/v3");
const FILES = [
  {
    path: "pkg/df_bg.wasm",
    sha256: "440b5d12b6ea7d95008736f844221d7874ee15de5cb10d3015002470fdba0432",
    load: async () => brotliDecompressSync(await readFile(resolve(root, "assets/deepfilternet3/v3/pkg/df_bg.wasm.br"))),
  },
  {
    path: "models/DeepFilterNet3_onnx.tar.gz",
    sha256: "c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616",
    load: async () => {
      const url = "https://cdn.jsdelivr.net/npm/deepfilternet3-noise-filter@1.0.2/dist/deepfilternet3/DeepFilterNet3_onnx.tar.gz";
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  },
];

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const file of FILES) {
  const target = resolve(TARGET, file.path);
  const existing = await readFile(target).catch(() => null);
  if (existing && digest(existing) === file.sha256) {
    console.log(`ok ${file.path}`);
    continue;
  }
  const bytes = await file.load();
  const actual = digest(bytes);
  if (actual !== file.sha256) throw new Error(`${file.path}: sha256 ${actual}, esperado ${file.sha256}`);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
  console.log(`pronto ${file.path} (${(bytes.length / 1e6).toFixed(1)} MB)`);
}
