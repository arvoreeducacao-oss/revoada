import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { colorFor } from "../components/Avatar";
import type { Seat } from "./model";

const FADE_MS = 900;
const SAMPLE = 12;
const DEFAULT_LIGHT = 0.66;
const TARGET_LUMINANCE = 0.27;
const lights = new Map<string, number>();

const LETTERBOXED = /\/(hqdefault|sddefault|default|0)\.jpg/;

export const coverStyle = (url: string): CSSProperties => ({ backgroundImage: `url("${url}")`, ...(LETTERBOXED.test(url) ? { backgroundSize: "auto 136%" } : {}) });

type Rgb = [number, number, number];

const averageOf = (url: string) =>
  new Promise<Rgb | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onerror = () => resolve(null);
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SAMPLE;
        canvas.height = SAMPLE;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
        const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE);
        const sum: Rgb = [0, 0, 0];
        for (let i = 0; i < data.length; i += 4) for (let channel = 0; channel < 3; channel += 1) sum[channel]! += data[i + channel]!;
        const pixels = data.length / 4;
        resolve([sum[0] / pixels, sum[1] / pixels, sum[2] / pixels]);
      } catch {
        resolve(null);
      }
    };
    image.src = url;
  });

const measureLight = async (url: string) => {
  const average = await averageOf(url);
  if (!average) return DEFAULT_LIGHT;
  const luminance = (0.2126 * average[0] + 0.7152 * average[1] + 0.0722 * average[2]) / 255;
  return Math.min(0.84, Math.max(0.42, TARGET_LUMINANCE / Math.max(0.05, luminance)));
};

const vivid = ([red, green, blue]: Rgb) => {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  if (max - min < 8) return null;
  const spread = max - min;
  const hue = max === red ? ((green - blue) / spread + 6) % 6 : max === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return `hsl(${Math.round(hue * 60)} 58% 46%)`;
};

const useLight = (url: string | null) => {
  const [light, setLight] = useState(DEFAULT_LIGHT);
  useEffect(() => {
    if (!url) return;
    const known = lights.get(url);
    if (known !== undefined) {
      setLight(known);
      return;
    }
    let current = true;
    void measureLight(url).then((value) => {
      lights.set(url, value);
      if (current) setLight(value);
    });
    return () => {
      current = false;
    };
  }, [url]);
  return light;
};

const tints = new Map<string, string>();

const useTints = (seats: Seat[]) => {
  const [, refresh] = useState(0);
  const faces = seats.slice(0, GLOWS.length).map((seat) => ({ id: seat.userId, url: seat.user?.avatarUrl ?? null }));
  const key = faces.map((face) => `${face.id}|${face.url ?? ""}`).join(",");
  useEffect(() => {
    let current = true;
    for (const { id, url } of faces) {
      if (!url || tints.has(url)) continue;
      void averageOf(url).then((average) => {
        tints.set(url, (average && vivid(average)) ?? colorFor(id));
        if (current) refresh((count) => count + 1);
      });
    }
    return () => {
      current = false;
    };
  }, [key]);
  return faces.map(({ id, url }) => (url && tints.get(url)) || colorFor(id));
};

const GLOWS = [
  { left: "26%", top: "26%" },
  { left: "82%", top: "20%" },
  { left: "70%", top: "88%" },
  { left: "14%", top: "90%" },
  { left: "92%", top: "64%" },
  { left: "30%", top: "8%" },
];

const REST_COLORS = ["hsl(38 62% 46%)", "hsl(172 46% 34%)", "hsl(328 38% 40%)", "hsl(222 42% 42%)"];

const withRest = (tints: string[]) => [...tints, ...REST_COLORS.slice(tints.length)];

export const Glows = ({ colors }: { colors: string[] }) => withRest(colors).map((color, index) => <b key={index} style={{ ...GLOWS[index], "--glow": color } as CSSProperties} />);

export const Backdrop = ({ url, seats }: { url: string | null; seats: Seat[] }) => {
  const [shown, setShown] = useState(url);
  const [leaving, setLeaving] = useState<string | null>(null);
  const light = useLight(url);
  const glows = useTints(seats);
  if (url !== shown) {
    setLeaving(shown);
    setShown(url);
  }
  useEffect(() => {
    if (leaving === null) return;
    const timer = setTimeout(() => setLeaving(null), FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  const style = useMemo(() => ({ "--art-light": light }) as CSSProperties, [light]);
  return (
    <div className={`rv-art ${url ? "" : "quiet"}`} aria-hidden="true" style={style}>
      {!url && <Glows colors={glows} />}
      {leaving && <i key={`out-${leaving}`} className="out" style={coverStyle(leaving)} />}
      {url && <i key={url} style={coverStyle(url)} />}
    </div>
  );
};
