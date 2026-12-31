export const WELLNESS_KINDS = ["water", "stretch", "gratitude"] as const;
export type WellnessKind = (typeof WELLNESS_KINDS)[number];
export const isWellnessKind = (value: unknown): value is WellnessKind => WELLNESS_KINDS.some((kind) => kind === value);

export const WELLNESS_MINUTES: Record<WellnessKind, readonly number[]> = { water: [15, 30], stretch: [30, 45, 60], gratitude: [60, 90, 120] };
export const isWellnessMinutes = (kind: WellnessKind, value: unknown): value is number => WELLNESS_MINUTES[kind].some((minutes) => minutes === value);
export const defaultWellnessMinutes = (kind: WellnessKind) => Math.max(...WELLNESS_MINUTES[kind]);

export type WellnessSounds = Record<WellnessKind, string[]>;
export const NO_WELLNESS_SOUNDS: WellnessSounds = { water: [], stretch: [], gratitude: [] };
export const wellnessSoundPath = (sound: string) => `/wellness/sounds/${sound}.mp3`;

export const wellnessSoundsIn = (files: string[]): WellnessSounds => {
  const names = files.flatMap((file) => /^((?:water|stretch|gratitude)[_-][\w-]{1,60})\.mp3$/.exec(file)?.[1] ?? []).sort();
  const of = (kind: WellnessKind) => names.filter((name) => name.startsWith(kind));
  return { water: of("water"), stretch: of("stretch"), gratitude: of("gratitude") };
};

export const anyWellnessSound = (sounds: WellnessSounds, kind: WellnessKind) => sounds[kind][Math.floor(Math.random() * sounds[kind].length)] ?? null;

export interface WellnessSetting {
  enabled: boolean;
  minutes: number;
  options: number[];
  nextInMs: number | null;
  updatedBy: string | null;
}
export type WellnessRoom = Record<WellnessKind, WellnessSetting>;
