const SHOW_DELAY_MS = 60;
let box: HTMLDivElement | null = null;
let current: HTMLElement | null = null;
let timer = 0;

const ensureBox = () => {
  if (box) return box;
  box = document.createElement("div");
  box.className = "tooltip";
  box.setAttribute("role", "tooltip");
  box.hidden = true;
  document.body.appendChild(box);
  return box;
};

const hide = () => {
  clearTimeout(timer);
  current = null;
  if (box) box.hidden = true;
};

const place = (target: HTMLElement, text: string) => {
  const el = ensureBox();
  el.textContent = text;
  if (target.dataset.keys) {
    const keys = document.createElement("kbd");
    keys.textContent = target.dataset.keys;
    el.prepend(keys);
  }
  el.hidden = false;
  el.dataset.side = "top";
  const rect = target.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  let left = rect.left + rect.width / 2 - width / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  let top = rect.top - height - 10;
  if (top < 8) {
    top = rect.bottom + 10;
    el.dataset.side = "bottom";
  }
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  const arrowX = rect.left + rect.width / 2 - left;
  el.style.setProperty("--arrow-x", `${Math.round(arrowX)}px`);
};

const tipOf = (target: HTMLElement) => {
  const owner = target.closest<HTMLElement>("[title], [data-tip]");
  if (!owner) return null;
  const title = owner.getAttribute("title");
  if (title !== null) {
    owner.dataset.tip = title;
    owner.removeAttribute("title");
  }
  const text = owner.dataset.tip?.split("\n")[0]?.trim();
  return text ? { owner, text } : null;
};

export const installTooltips = () => {
  document.addEventListener("pointerover", (event) => {
    const found = tipOf(event.target as HTMLElement);
    if (!found) {
      if (current) hide();
      return;
    }
    if (found.owner === current) return;
    clearTimeout(timer);
    current = found.owner;
    timer = window.setTimeout(() => {
      if (current !== found.owner || !found.owner.isConnected) return;
      place(found.owner, found.owner.dataset.tip ?? found.text);
    }, SHOW_DELAY_MS);
  });
  document.addEventListener("pointerout", (event) => {
    if (!current) return;
    const to = event.relatedTarget as Node | null;
    if (to && current.contains(to)) return;
    hide();
  });
  document.addEventListener("focusin", (event) => {
    const target = event.target as HTMLElement;
    if (!target.matches(":focus-visible") || target.matches("input, textarea, [contenteditable]")) return;
    const found = tipOf(target);
    if (!found || found.owner !== target) return;
    clearTimeout(timer);
    current = target;
    place(target, target.dataset.tip ?? found.text);
  });
  document.addEventListener("focusout", (event) => event.target === current && hide());
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", (event) => event.key === "Escape" && hide());
  document.addEventListener("scroll", hide, true);
  window.addEventListener("blur", hide);
};

const syncRange = (el: HTMLInputElement) => {
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const value = Number(el.value);
  el.style.setProperty("--fill", `${Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100))}%`);
};

export const installRangeFill = () => {
  const syncAll = () => document.querySelectorAll<HTMLInputElement>("input[type=range]").forEach(syncRange);
  document.addEventListener("input", (event) => {
    const el = event.target;
    if (el instanceof HTMLInputElement && el.type === "range") syncRange(el);
  }, true);
  new MutationObserver(syncAll).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
  syncAll();
};
