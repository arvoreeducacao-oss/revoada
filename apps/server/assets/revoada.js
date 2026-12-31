(() => {
  const { home: path, site } = document.currentScript.dataset;
  const { origin } = location;
  const home = origin + path;
  const origins = [origin, site];
  const boot = (() => {
    try {
      return JSON.parse(window.name) ?? {};
    } catch {
      return {};
    }
  })();
  const listeners = { players: new Set(), state: new Set(), message: new Set(), server: new Set(), recording: new Set() };
  const waiting = [];
  const unsent = [];
  let port = null;
  let ready = false;
  let me = null;
  let host = null;
  let players = [];
  let state = {};
  let recorded = null;

  const post = (message) => (port ? port.postMessage(message) : unsent.push(message));
  const emit = (kind, ...args) => {
    for (const listener of [...listeners[kind]]) listener(...args);
  };
  const merge = (patch) => {
    state = { ...state, ...patch };
    for (const key of Object.keys(patch)) if (patch[key] === null) delete state[key];
  };
  const playerOf = (id) => players.find((player) => player.id === id) ?? null;

  const receive = (message) => {
    if (message.t === "welcome") {
      ({ players, host, state } = message);
      me = playerOf(message.me) ?? { id: message.me, name: "Você", avatar: null };
      if (ready) {
        emit("players", players);
        emit("state", state, state);
        return;
      }
      ready = true;
      for (const run of waiting.splice(0)) run(revoada);
    } else if (message.t === "players") {
      ({ players, host } = message);
      emit("players", players);
    } else if (message.t === "set") {
      merge(message.patch);
      emit("state", state, message.patch, playerOf(message.from));
    } else if (message.t === "recording") {
      emit("recording", { ms: message.ms, level: message.level });
    } else if (message.t === "recorded") {
      recorded?.(message.audio && { audio: message.audio, ms: message.ms });
      recorded = null;
    } else if (message.t === "message" && message.from === "server") {
      emit("server", message.data);
    } else if (message.t === "message") {
      emit("message", message.data, playerOf(message.from));
    }
  };

  const revoada = {
    get me() {
      return me;
    },
    get players() {
      return players;
    },
    get host() {
      return playerOf(host);
    },
    get isHost() {
      return me !== null && me.id === host;
    },
    get state() {
      return state;
    },
    ready: (run) => {
      if (!run) return new Promise((resolve) => revoada.ready(resolve));
      if (ready) run(revoada);
      else waiting.push(run);
    },
    on: (kind, listener) => {
      if (!listeners[kind]) throw new Error(`revoada.on: use "players", "state", "message", "server" ou "recording"`);
      listeners[kind].add(listener);
      return () => listeners[kind].delete(listener);
    },
    send: (data, to) => post({ t: "send", data, to: typeof to === "object" && to ? to.id : to }),
    set: (patch) => post({ t: "set", patch }),
    record: (ms) =>
      new Promise((resolve) => {
        if (recorded) return resolve(null);
        recorded = resolve;
        post({ t: "record", ms });
      }),
    stopRecording: () => post({ t: "stopRecording" }),
    leave: () => post({ t: "leave" }),
  };

  const makeStorage = (items, onChange) => {
    const data = new Map(Object.entries(items));
    const methods = {
      getItem: (key) => data.get(String(key)) ?? null,
      setItem: (key, value) => {
        data.set(String(key), String(value));
        onChange(data);
      },
      removeItem: (key) => {
        if (data.delete(String(key))) onChange(data);
      },
      clear: () => {
        data.clear();
        onChange(data);
      },
      key: (index) => [...data.keys()][index] ?? null,
    };
    return new Proxy(methods, {
      get: (target, key) => (key === "length" ? data.size : key in target ? target[key] : data.get(String(key))),
      set: (target, key, value) => {
        target.setItem(key, value);
        return true;
      },
      has: (target, key) => key in target || data.has(String(key)),
      deleteProperty: (target, key) => {
        target.removeItem(key);
        return true;
      },
      ownKeys: () => [...data.keys()],
      getOwnPropertyDescriptor: (_target, key) => (data.has(String(key)) ? { value: data.get(String(key)), writable: true, enumerable: true, configurable: true } : undefined),
    });
  };

  const inSite = (address) => {
    const text = String(address);
    if (!URL.canParse(text, document.baseURI) || players.some((player) => player.avatar === text)) return address;
    const { href, origin } = new URL(text, document.baseURI);
    return origins.includes(origin) && !href.startsWith(home) ? home + href.slice(origin.length + 1) : address;
  };
  const moveProperty = (type, name) => {
    const own = Object.getOwnPropertyDescriptor(type.prototype, name);
    Object.defineProperty(type.prototype, name, {
      ...own,
      set(address) {
        own.set.call(this, inSite(address));
      },
    });
  };
  for (const type of [HTMLImageElement, HTMLMediaElement, HTMLSourceElement, HTMLScriptElement, HTMLIFrameElement]) moveProperty(type, "src");
  moveProperty(HTMLLinkElement, "href");
  const { setAttribute } = Element.prototype;
  Element.prototype.setAttribute = function (name, value) {
    setAttribute.call(this, name, /^(src|href|poster)$/i.test(name) ? inSite(value) : value);
  };
  const { open } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, address, ...rest) {
    open.call(this, method, inSite(address), ...rest);
  };
  const ask = window.fetch;
  window.fetch = (request, options) => ask(request instanceof Request ? new Request(inSite(request.url), request) : inSite(request), options);
  window.Audio = function (address) {
    const audio = document.createElement("audio");
    audio.preload = "auto";
    if (address !== undefined) audio.src = address;
    return audio;
  };

  let saving = null;
  const save = (data) => {
    clearTimeout(saving);
    saving = setTimeout(() => post({ t: "save", items: Object.fromEntries(data) }), 300);
  };
  Object.defineProperty(window, "localStorage", { value: makeStorage(boot.saved ?? {}, save), configurable: true });
  Object.defineProperty(window, "sessionStorage", { value: makeStorage({}, () => undefined), configurable: true });
  Object.defineProperty(window, "revoada", { value: revoada });

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data !== "revoada:port" || port) return;
    [port] = event.ports;
    port.onmessage = ({ data }) => receive(data);
    for (const message of unsent.splice(0)) port.postMessage(message);
  });
  window.parent.postMessage("revoada:ready", "*");
})();
