import { DEFAULT_PROFILE, type User } from "@parrot/shared";

export const DisplayName = ({ user, className = "" }: { user: Pick<User, "name" | "profile">; className?: string }) => {
  const profile = user.profile ?? DEFAULT_PROFILE;
  return <span className={`display-name name-font-${profile.font} name-style-${profile.nameStyle} ${className}`.trim()}>{user.name}</span>;
};
