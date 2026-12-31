export interface RemovableElement {
  remove(): void;
}

export interface AudioContainer<E extends RemovableElement> {
  appendChild(element: E): unknown;
}

export interface AttachableAudio<E extends RemovableElement> {
  attach(): E;
  detach(): E[];
}

export const createAudioElements = <E extends RemovableElement>(container: AudioContainer<E>) => {
  const elements = new Map<string, E>();
  const release = (trackSid: string) => {
    elements.get(trackSid)?.remove();
    elements.delete(trackSid);
  };
  return {
    attach(trackSid: string, track: AttachableAudio<E>) {
      const element = track.attach();
      const previous = elements.get(trackSid);
      if (previous && previous !== element) previous.remove();
      elements.set(trackSid, element);
      container.appendChild(element);
      return element;
    },
    detach(trackSid: string, track: AttachableAudio<E>) {
      release(trackSid);
      track.detach().forEach((element) => element.remove());
    },
    forEach(callback: (element: E) => void) {
      elements.forEach((element) => callback(element));
    },
    clear() {
      elements.forEach((element) => element.remove());
      elements.clear();
    },
  };
};
