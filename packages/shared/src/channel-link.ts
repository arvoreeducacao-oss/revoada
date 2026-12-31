const CHANNEL_LINK = /^#channel=([0-9a-f-]{36})$/;

export const channelLink = (publicUrl: string, channelId: string) => `${publicUrl}/#channel=${channelId}`;

export const channelIdFromHash = (hash: string) => CHANNEL_LINK.exec(hash)?.[1] ?? null;
