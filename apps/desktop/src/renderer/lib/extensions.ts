import type { ExtensionId } from "@parrot/shared";

export const hasExtension = (enabled: readonly ExtensionId[] | null, id: ExtensionId) => enabled === null || enabled.includes(id);
