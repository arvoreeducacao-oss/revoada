import { setState, type Notice } from "./store";

let noticeSeq = 0;

export const showNotice = (notice: Omit<Notice, "id">) => {
  const id = ++noticeSeq;
  setState({ notice: { ...notice, id } });
  return id;
};

export const dismissNotice = (id?: number) => setState((prev) => (id === undefined || prev.notice?.id === id ? { notice: null } : {}));
