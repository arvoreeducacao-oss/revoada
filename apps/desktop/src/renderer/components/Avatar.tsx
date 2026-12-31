import type { CSSProperties } from "react";
import type { User } from "@parrot/shared";

const palette = ["#4752c4", "#1a7f44", "#9a6700", "#c62f33", "#b8307a", "#11806a", "#b35a10"];
export const colorFor = (id: string) => palette[[...id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % palette.length];

export type AvatarUser = Pick<User, "id" | "name" | "avatarUrl"> & Partial<Pick<User, "profile" | "status">>;

export const Avatar = ({ user, size = 32, online }: { user: AvatarUser | null | undefined; size?: number; online?: boolean }) => {
  const initials = (user?.name ?? "?").split(" ").slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  const frame = user?.profile?.frame ?? "none";
  const style: CSSProperties & { "--frame-w"?: string } = { width: size, height: size, fontSize: size * 0.4, background: user?.avatarUrl ? "transparent" : colorFor(user?.id ?? "x") };
  if (frame !== "none") style["--frame-w"] = `${Math.max(2, size * 0.06)}px`;
  return (
    <span className="avatar" style={style}>
      {user?.avatarUrl ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" /> : initials}
      {frame !== "none" && <span className={`avatar-frame frame-${frame}`} aria-hidden="true" />}
      {online !== undefined && <span className={`presence ${online ? user?.status ?? "online" : "offline"}`} />}
    </span>
  );
};
