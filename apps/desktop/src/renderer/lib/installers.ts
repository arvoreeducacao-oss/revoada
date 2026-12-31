import { useEffect, useState } from "react";
import { INSTALLERS_PATH, type InstallerTarget, type Installers } from "@parrot/shared";
import { http } from "./api";
import { showNotice } from "./notice";
import { getState } from "./store";

type Computer = "mac" | "linux";
type ChipHints = Navigator & { userAgentData?: { getHighEntropyValues: (hints: string[]) => Promise<{ architecture?: string }> } };

export const INSTALLER_LABELS: Record<InstallerTarget, string> = {
  "mac-arm64": "Mac com chip Apple",
  "mac-x64": "Mac com chip Intel",
  "linux-appimage": "AppImage",
  "linux-deb": "Ubuntu e Debian (.deb)",
  "linux-rpm": "Fedora (.rpm)",
};

const computerHere = (): Computer | null => {
  if (/macintosh/i.test(navigator.userAgent)) return navigator.maxTouchPoints > 1 ? null : "mac";
  return /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent) ? "linux" : null;
};

const hasIntelChip = async () => {
  const hints = await (navigator as ChipHints).userAgentData?.getHighEntropyValues(["architecture"]).catch(() => null);
  return hints?.architecture === "x86";
};

export interface InstallerChoices {
  version: string;
  targets: InstallerTarget[];
}

const choicesHere = async (): Promise<InstallerChoices | null> => {
  const computer = computerHere();
  if (!computer) return null;
  const [{ version, files }, intel] = await Promise.all([http<Installers>(INSTALLERS_PATH), hasIntelChip()]);
  const targets = files.map((file) => file.target).filter((target) => target.startsWith(computer));
  if (!version || targets.length === 0) return null;
  const first: InstallerTarget = computer === "linux" ? "linux-appimage" : intel ? "mac-x64" : "mac-arm64";
  return { version, targets: targets.sort((a, b) => Number(b === first) - Number(a === first)) };
};

export const useInstallerChoices = () => {
  const [choices, setChoices] = useState<InstallerChoices | null>(null);
  useEffect(() => {
    let gone = false;
    if (window.PARROT_WEB) void choicesHere().then((found) => !gone && setChoices(found), () => undefined);
    return () => {
      gone = true;
    };
  }, []);
  return choices;
};

const save = (url: string) => {
  if (!window.PARROT_WEB) return void window.parrot.openExternal(url);
  const link = Object.assign(document.createElement("a"), { href: url, download: "" });
  document.body.append(link);
  link.click();
  link.remove();
};

export const downloadInstaller = async (target: InstallerTarget) => {
  try {
    const file = (await http<Installers>(INSTALLERS_PATH)).files.find((installer) => installer.target === target);
    if (file) save(`${getState().serverUrl}${file.url}`);
    else showNotice({ tone: "error", text: "Este instalador ainda não está pronto. Tente de novo em alguns minutos." });
  } catch {
    showNotice({ tone: "error", text: "Não deu para baixar o instalador. Tente de novo." });
  }
};
