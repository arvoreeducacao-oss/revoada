import { isBubble, listNames } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { AnimatePresence, Rise } from "../components/Motion";
import { acceptInvite, admitKnock, declineInvite, dismissKnock, firstName } from "../lib/bubbles";
import { useAppState } from "../lib/store";
import { useVoiceState } from "../lib/voice";
import { useVisibleInvites } from "./model";

const Ask = ({ id, userId, title, hint, yes, no, yesLabel }: { id: string; userId: string; title: string; hint: string; yes: () => void; no: () => void; yesLabel: string }) => {
  const { users } = useAppState();
  return (
    <Rise key={id} y={-8} className="rv-ask" role="alertdialog" aria-label={title} data-testid={`ask-${id}`}>
      <Avatar user={users[userId]} size={44} />
      <span className="rv-ask-text">
        <strong>{title}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <button type="button" className="rv-btn" onClick={no}>Agora não</button>
      <button type="button" className="rv-btn primary" onClick={yes}>{yesLabel}</button>
    </Rise>
  );
};

export const Invites = () => {
  const { bubbleKnocks, voice: participants, users, me, channels } = useAppState();
  const { channelId } = useVoiceState();
  const invites = useVisibleInvites();
  const knocks = bubbleKnocks.filter((knock) => knock.bubbleId === channelId && channels.some((channel) => channel.id === channelId && isBubble(channel)));
  const nameOf = (userId: string) => firstName(users[userId]?.name);
  const company = (bubbleId: string, byUserId: string) => participants.filter((participant) => participant.channelId === bubbleId && participant.userId !== byUserId && participant.userId !== me?.id).map((participant) => nameOf(participant.userId));
  return (
    <div className="rv-asks" aria-live="polite">
      <AnimatePresence>
        {invites.map((invite) => {
          const others = company(invite.bubbleId, invite.byUserId);
          return <Ask key={`invite-${invite.bubbleId}`} id={`invite-${invite.bubbleId}`} userId={invite.byUserId} title={`${nameOf(invite.byUserId)} te chama para uma bolha`} hint={others.length > 0 ? `Com ${listNames(others)}` : ""} yesLabel="Entrar" yes={() => void acceptInvite(invite)} no={() => void declineInvite(invite)} />;
        })}
        {knocks.map((knock) => (
          <Ask key={`knock-${knock.userId}`} id={`knock-${knock.userId}`} userId={knock.userId} title={`${nameOf(knock.userId)} quer entrar na bolha`} hint="" yesLabel="Deixar entrar" yes={() => void admitKnock(knock)} no={() => dismissKnock(knock)} />
        ))}
      </AnimatePresence>
    </div>
  );
};
