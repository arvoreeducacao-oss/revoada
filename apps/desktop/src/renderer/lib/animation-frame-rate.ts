const FRAMES_PER_SECOND = 24;

const stepsFor = (durationMs: number) => Math.max(1, Math.round((durationMs / 1000) * FRAMES_PER_SECOND));

const limitFrameRate = (animation: Animation) => {
  const effect = animation.effect;
  if (!(animation instanceof CSSAnimation) || !effect) return;
  const timing = effect.getTiming();
  if (timing.iterations !== Infinity || typeof timing.duration !== "number" || timing.easing !== "linear") return;
  effect.updateTiming({ easing: `steps(${stepsFor(timing.duration)})` });
};

export const installAnimationFrameRateLimit = () => {
  document.addEventListener("animationstart", (event) => {
    if (event.target instanceof Element) event.target.getAnimations({ subtree: true }).forEach(limitFrameRate);
  });
};
