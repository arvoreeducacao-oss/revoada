import { useEffect } from "react";
import { useAppState } from "../lib/store";
import { dismissNotice } from "../lib/rooms";
import { Icon } from "./Icon";
import { emojify } from "../lib/twemoji";
import { AnimatePresence, Rise } from "./Motion";

const NOTICE_TIMEOUT_MS = 6000;

export const NoticeBar = () => {
  const { notice } = useAppState();

  useEffect(() => {
    if (!notice || notice.action) return;
    const timer = setTimeout(() => dismissNotice(notice.id), NOTICE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <AnimatePresence>
      {notice && (
    <Rise key={notice.id} y={-8} className={`notice ${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"} data-testid="notice">
      {!notice.action && <span className="notice-timer" style={{ animationDuration: `${NOTICE_TIMEOUT_MS}ms` }} aria-hidden="true" />}
      <span>{emojify(notice.text, "notice")}</span>
      {notice.action && (
        <button
          className={`btn small-btn ${notice.secondary ? "primary" : ""}`}
          onClick={() => {
            dismissNotice(notice.id);
            notice.action!.run();
          }}
          data-testid="notice-action"
        >
          {notice.action.label}
        </button>
      )}
      {notice.secondary ? (
        <button
          className="btn small-btn"
          onClick={() => {
            dismissNotice(notice.id);
            notice.secondary!.run();
          }}
          data-testid="notice-secondary"
        >
          {notice.secondary.label}
        </button>
      ) : (
        <button className="icon-btn" title="Fechar aviso" aria-label="Fechar aviso" onClick={() => dismissNotice(notice.id)} data-testid="notice-close">
          <Icon name="close" size={16} />
        </button>
      )}
    </Rise>
      )}
    </AnimatePresence>
  );
};
