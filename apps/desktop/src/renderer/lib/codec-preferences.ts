export interface CodecCapability {
  mimeType: string;
  sdpFmtpLine?: string;
}

const isH264 = (codec: CodecCapability) => codec.mimeType.toLowerCase() === "video/h264";
const isHighProfileH264 = (codec: CodecCapability) => isH264(codec) && /profile-level-id=64/i.test(codec.sdpFmtpLine ?? "");

export const preferHighProfileH264 = <C extends CodecCapability>(codecs: C[]): C[] => {
  const high = codecs.filter(isHighProfileH264);
  if (high.length === 0) return codecs;
  const others = codecs.filter((codec) => !isHighProfileH264(codec));
  const firstH264 = others.findIndex(isH264);
  const insertAt = firstH264 === -1 ? others.length : firstH264;
  return [...others.slice(0, insertAt), ...high, ...others.slice(insertAt)];
};

export const installVideoCodecPreferences = () => {
  const addTransceiver = RTCPeerConnection.prototype.addTransceiver;
  RTCPeerConnection.prototype.addTransceiver = function (this: RTCPeerConnection, trackOrKind: MediaStreamTrack | string, init?: RTCRtpTransceiverInit) {
    const transceiver = addTransceiver.call(this, trackOrKind, init);
    const kind = typeof trackOrKind === "string" ? trackOrKind : trackOrKind.kind;
    const codecs = kind === "video" ? RTCRtpSender.getCapabilities("video")?.codecs : undefined;
    const preferred = codecs ? preferHighProfileH264(codecs) : undefined;
    if (preferred && preferred !== codecs) {
      try {
        transceiver.setCodecPreferences(preferred);
      } catch (error) {
        console.warn("Preferência de codec recusada, seguindo com a padrão:", error);
      }
    }
    return transceiver;
  };
};
