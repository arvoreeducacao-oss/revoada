export const EXTENSIONS = ["news", "music", "store"] as const;
export type ExtensionId = (typeof EXTENSIONS)[number];

export const enabledExtensions = (wanted: string[] | null): ExtensionId[] => {
  if (!wanted) return [...EXTENSIONS];
  const unknown = wanted.filter((id) => !(EXTENSIONS as readonly string[]).includes(id));
  if (unknown.length > 0) throw new Error(`REVOADA_EXTENSIONS: não conheço ${unknown.join(", ")}. Existem: ${EXTENSIONS.join(", ")}`);
  return EXTENSIONS.filter((id) => wanted.includes(id));
};
