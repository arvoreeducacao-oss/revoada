const KEYBOARD_MIN = 120;

export const fitAboveKeyboard = () => {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  const fit = () => {
    const open = view.scale === 1 && root.clientHeight - view.height > KEYBOARD_MIN;
    if (!open) {
      root.style.removeProperty("--above-keyboard");
      root.style.removeProperty("--safe-bottom");
      root.style.removeProperty("--app-bar-height");
      return;
    }
    root.style.setProperty("--above-keyboard", `${Math.round(view.height)}px`);
    root.style.setProperty("--safe-bottom", "0px");
    root.style.setProperty("--app-bar-height", "0px");
    if (view.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
  };
  view.addEventListener("resize", fit);
  view.addEventListener("scroll", fit);
};
