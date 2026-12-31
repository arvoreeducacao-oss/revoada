export const APP_SOUNDS = ["mic-on", "mic-off", "hear-on", "hear-off", "screen-on", "screen-off", "mentioned", "poke", "hand", "call", "knock", "admitted", "removed", "water", "stretch", "gratitude"] as const;
export type AppSound = (typeof APP_SOUNDS)[number];

export const MELODY_COUNT = 24;
export type Melody = `${"enter" | "leave"}-${number}`;

export const melodyOf = (moment: "enter" | "leave", user: { melody?: number } | null | undefined): Melody => `${moment}-${((user?.melody ?? 0) % MELODY_COUNT) + 1}`;
