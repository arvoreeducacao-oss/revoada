import assert from "node:assert/strict";
import { test } from "node:test";
import { createAudioElements, type AttachableAudio } from "../apps/desktop/src/renderer/lib/audio-elements.ts";

class FakeElement {
  readonly body: FakeElement[];
  constructor(body: FakeElement[]) {
    this.body = body;
  }
  remove() {
    const index = this.body.indexOf(this);
    if (index >= 0) this.body.splice(index, 1);
  }
}

const setup = () => {
  const body: FakeElement[] = [];
  const container = {
    appendChild: (element: FakeElement) => {
      element.remove();
      body.push(element);
    },
  };
  return { body, elements: createAudioElements<FakeElement>(container) };
};

const trackDetachedByLivekit = (body: FakeElement[]): AttachableAudio<FakeElement> => ({
  attach: () => new FakeElement(body),
  detach: () => [],
});

test("unsubscribe removes the element even when livekit already detached it", () => {
  const { body, elements } = setup();
  const track = trackDetachedByLivekit(body);
  elements.attach("TR_a", track);
  assert.equal(body.length, 1);
  elements.detach("TR_a", track);
  assert.equal(body.length, 0);
});

test("unsubscribe also removes elements returned by detach", () => {
  const { body, elements } = setup();
  const attached = new FakeElement(body);
  const track: AttachableAudio<FakeElement> = { attach: () => attached, detach: () => [attached] };
  elements.attach("TR_a", track);
  elements.detach("TR_a", track);
  assert.equal(body.length, 0);
});

test("resubscribing the same track sid does not duplicate the element", () => {
  const { body, elements } = setup();
  elements.attach("TR_a", trackDetachedByLivekit(body));
  elements.attach("TR_a", trackDetachedByLivekit(body));
  assert.equal(body.length, 1);
});

test("resubscribing with the same element keeps it mounted once", () => {
  const { body, elements } = setup();
  const attached = new FakeElement(body);
  const track: AttachableAudio<FakeElement> = { attach: () => attached, detach: () => [] };
  elements.attach("TR_a", track);
  elements.attach("TR_a", track);
  assert.equal(body.length, 1);
});

test("clear removes every mounted element", () => {
  const { body, elements } = setup();
  elements.attach("TR_a", trackDetachedByLivekit(body));
  elements.attach("TR_b", trackDetachedByLivekit(body));
  elements.clear();
  assert.equal(body.length, 0);
});
