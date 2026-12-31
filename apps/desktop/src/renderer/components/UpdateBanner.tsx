import { useState } from "react";
import { installUpdate, useUpdateState } from "../lib/update";
import { Icon } from "./Icon";

export const UpdateBanner = () => {
  const update = useUpdateState();
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  if (update.status !== "ready" || update.version === dismissedVersion) return null;
  const onWeb = window.PARROT_WEB === true;
  const text = onWeb ? "Tem uma versão nova da Revoada." : `Revoada ${update.version} pronta pra instalar.`;
  const action = onWeb ? "Recarregar" : "Reiniciar e atualizar";
  return (
    <div className="update-banner" role="status" data-testid="update-banner">
      <span className="update-banner-text">{text}</span>
      <button className="update-banner-action" onClick={() => void installUpdate()} data-testid="update-banner-install">{action}</button>
      <button className="update-banner-close" title="Agora não" aria-label="Fechar aviso de atualização" onClick={() => setDismissedVersion(update.version)} data-testid="update-banner-close">
        <Icon name="close" size={18} animate={false} />
      </button>
    </div>
  );
};
