import { isAttachmentImageMime, isAttachmentVideoMime, type Attachment } from "@parrot/shared";
import { api } from "../lib/api";
import { Icon } from "./Icon";

export interface PendingAttachment {
  id: string;
  name: string;
  previewUrl: string | null;
  video: boolean;
  progress: number;
  attachment: Attachment | null;
}

export const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`);

const SINGLE_MAX_WIDTH = 550;
const SINGLE_MAX_HEIGHT = 350;

const imageBox = (attachment: Attachment) => {
  if (!attachment.width || !attachment.height) return undefined;
  const scale = Math.min(SINGLE_MAX_WIDTH / attachment.width, SINGLE_MAX_HEIGHT / attachment.height, 1);
  return { width: Math.round(attachment.width * scale), aspectRatio: `${attachment.width} / ${attachment.height}` };
};

export const AttachmentList = ({ attachments, onOpen, onLoad }: { attachments: Attachment[]; onOpen: (attachment: Attachment) => void; onLoad?: () => void }) => (
  <div className="attachments">
    {attachments.map((attachment) => {
      const url = api.attachmentUrl(attachment.url);
      if (isAttachmentImageMime(attachment.mime)) {
        return (
          <button key={attachment.id} className="attachment-image" style={imageBox(attachment)} onClick={() => onOpen(attachment)} aria-label={attachment.name} data-testid={`attachment-${attachment.id}`}>
            <img src={url} alt={attachment.name} loading="lazy" onLoad={onLoad} data-testid="message-image" />
          </button>
        );
      }
      if (isAttachmentVideoMime(attachment.mime)) {
        return (
          <div key={attachment.id} className="attachment-video" title={attachment.name} data-testid={`attachment-${attachment.id}`}>
            <video src={url} controls preload="metadata" playsInline onLoadedMetadata={onLoad} data-testid="message-video" />
          </div>
        );
      }
      return (
        <div key={attachment.id} className="attachment-file" data-testid={`attachment-${attachment.id}`}>
          <span className="attachment-file-icon"><Icon name="file" size={24} animate={false} /></span>
          <span className="attachment-file-text"><a href={url} onClick={(e) => { e.preventDefault(); window.parrot.openExternal(url); }}>{attachment.name}</a><small>{formatSize(attachment.size)}</small></span>
          <a className="attachment-file-download" href={url} download={attachment.name} title="Baixar" aria-label={`Baixar ${attachment.name}`} onClick={(e) => { e.preventDefault(); window.parrot.openExternal(url); }}><Icon name="download" size={20} /></a>
        </div>
      );
    })}
  </div>
);

export const PendingAttachments = ({ files, onRemove }: { files: PendingAttachment[]; onRemove: (id: string) => void }) => (
  <div className="pending-attachments" data-testid="pending-attachments">
    {files.map((item) => {
      const percent = Math.round(item.progress * 100);
      return (
        <div key={item.id} className={`pending-attachment ${item.attachment ? "done" : "uploading"}`} data-testid="attachment-pending">
          {item.previewUrl ? (item.video ? <video src={item.previewUrl} muted playsInline preload="metadata" /> : <img src={item.previewUrl} alt="" />) : <span className="pending-attachment-icon"><Icon name="file" size={40} /></span>}
          {!item.attachment && (
            <div className="attachment-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Enviando ${item.name}`}>
              <span style={{ width: `${percent}%` }} />
            </div>
          )}
          <span className="pending-attachment-name" title={item.name}>{item.name}</span>
          <button className="pending-attachment-remove" title="Remover anexo" aria-label={`Remover ${item.name}`} onClick={() => onRemove(item.id)} data-testid="attachment-remove"><Icon name="trash" size={18} /></button>
        </div>
      );
    })}
  </div>
);
