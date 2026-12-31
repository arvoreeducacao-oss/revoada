export const INSTALLERS_PATH = "/installers";
export const INSTALLER_FILES_PATH = `${INSTALLERS_PATH}/files`;

export const INSTALLER_ENDINGS = {
  "mac-arm64": "-mac-arm64.dmg",
  "mac-x64": "-mac-x64.dmg",
  "linux-appimage": "-linux-x86_64.AppImage",
  "linux-deb": "-linux-amd64.deb",
  "linux-rpm": "-linux-x86_64.rpm",
} as const;

export type InstallerTarget = keyof typeof INSTALLER_ENDINGS;

export const installerTargetOf = (file: string) => (Object.keys(INSTALLER_ENDINGS) as InstallerTarget[]).find((target) => file.endsWith(INSTALLER_ENDINGS[target])) ?? null;

export interface Installer {
  target: InstallerTarget;
  size: number;
  url: string;
}

export interface Installers {
  version: string | null;
  files: Installer[];
}
