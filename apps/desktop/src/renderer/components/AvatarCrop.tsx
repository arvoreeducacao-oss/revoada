import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const OUTPUT = 512;
const STAGE = 320;

export const AvatarCrop = ({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (blob: Blob) => Promise<void> }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setError("Não consegui abrir essa imagem.");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const baseScale = image ? STAGE / Math.min(image.width, image.height) : 1;
  const scale = baseScale * zoom;

  const clamp = (o: { x: number; y: number }) => {
    if (!image) return o;
    const w = image.width * scale;
    const h = image.height * scale;
    const maxX = Math.max(0, (w - STAGE) / 2);
    const maxY = Math.max(0, (h - STAGE) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, o.x)), y: Math.max(-maxY, Math.min(maxY, o.y)) };
  };

  const draw = (ctx: CanvasRenderingContext2D, size: number) => {
    if (!image) return;
    const k = size / STAGE;
    ctx.clearRect(0, 0, size, size);
    const w = image.width * scale * k;
    const h = image.height * scale * k;
    ctx.drawImage(image, (size - w) / 2 + offset.x * k, (size - h) / 2 + offset.y * k, w, h);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) draw(ctx, STAGE);
  });

  useEffect(() => setOffset((o) => clamp(o)), [zoom, image]);

  const finish = async () => {
    if (!image) return;
    setSaving(true);
    setError(null);
    const out = document.createElement("canvas");
    out.width = OUTPUT;
    out.height = OUTPUT;
    draw(out.getContext("2d")!, OUTPUT);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/webp", 0.9));
    if (!blob) {
      setError("Falha ao gerar a imagem.");
      setSaving(false);
      return;
    }
    try {
      await onDone(blob);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop above-settings" onClick={onCancel}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Recortar foto">
        <header><h2>Recortar foto</h2></header>
        <div className="form">
          <div
            className="crop-stage"
            data-testid="crop-stage"
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              setOffset(clamp({ x: drag.current.ox + (e.clientX - drag.current.x), y: drag.current.oy + (e.clientY - drag.current.y) }));
            }}
            onPointerUp={() => (drag.current = null)}
            onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - Math.sign(e.deltaY) * 0.1)))}
          >
            <canvas ref={canvasRef} width={STAGE} height={STAGE} />
          </div>
          <div className="crop-controls">
            <span className="muted small">Zoom</span>
            <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} data-testid="crop-zoom" />
          </div>
          <p className="muted small">Arraste pra posicionar. O círculo é o que os outros vão ver.</p>
          {error && <p className="error">{error}</p>}
        </div>
        <footer>
          <button className="btn" onClick={onCancel}>Cancelar</button>
          <button className="btn primary" onClick={finish} disabled={!image || saving} data-testid="crop-save">{saving ? "Salvando…" : "Usar essa foto"}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
