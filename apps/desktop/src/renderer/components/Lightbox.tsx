import { useRef } from "react";
import { createPortal } from "react-dom";
import { isAttachmentVideoMime, type Attachment } from "@parrot/shared";
import { api } from "../lib/api";
import { useDismiss } from "../lib/dismiss";
import { Icon } from "./Icon";

export const Lightbox = ({ attachment, onClose }: { attachment: Attachment; onClose: () => void }) => {
  const frameRef = useRef<HTMLDivElement>(null);
  useDismiss(true, onClose, () => frameRef.current);
  const url = api.attachmentUrl(attachment.url);
  const dimensions = attachment.width && attachment.height ? `${attachment.width} × ${attachment.height}` : null;

  return createPortal(
    <div className="lightbox-backdrop" role="dialog" aria-label={attachment.name} data-testid="lightbox">
      <button className="lightbox-close icon-btn" title="Fechar" aria-label="Fechar" onClick={onClose} data-testid="lightbox-close">
        <Icon name="close" size={20} />
      </button>
      <div className="lightbox-frame" ref={frameRef}>
        {isAttachmentVideoMime(attachment.mime) ? <video src={url} controls autoPlay playsInline data-testid="lightbox-video" /> : <img src={url} alt={attachment.name} />}
        <div className="lightbox-bar">
          <span className="lightbox-name" title={attachment.name}>{attachment.name}</span>
          {dimensions && <span className="muted small">{dimensions}</span>}
          <button className="btn small-btn" onClick={() => window.parrot.openExternal(url)} data-testid="lightbox-open-external">Abrir no navegador</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
