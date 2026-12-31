import { useEffect, useState } from "react";
import { LOGIN_OPTIONS_PATH, type LoginOptions } from "@parrot/shared";
import { login, storage } from "./api";
import { setState, useAppState } from "./store";

export const useSignIn = () => {
  const { serverUrl, loginError } = useAppState();
  const [packaged, setPackaged] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [hint, setHint] = useState("");

  useEffect(() => {
    void window.parrot.getConfig().then((config) => setPackaged(config.isPackaged));
  }, []);

  useEffect(() => {
    const leaving = new AbortController();
    fetch(`${serverUrl}${LOGIN_OPTIONS_PATH}`, { signal: leaving.signal })
      .then((response) => (response.ok ? (response.json() as Promise<LoginOptions>) : { hint: "" }))
      .then((options) => setHint(typeof options.hint === "string" ? options.hint : ""))
      .catch(() => undefined);
    return () => leaving.abort();
  }, [serverUrl]);

  return {
    serverUrl,
    hint,
    loginError,
    packaged,
    waiting,
    withGoogle: () => {
      setState({ loginError: null });
      setWaiting(!window.PARROT_WEB);
      void window.parrot.openExternal(`${serverUrl}/auth/google`);
    },
    withCode: (code: string) => {
      if (code.trim()) void login(code.trim());
    },
    asDeveloper: async (email: string) => {
      const response = await fetch(`${serverUrl}/auth/dev?email=${encodeURIComponent(email)}`);
      const html = await response.text();
      const token = html.match(/<code>([^<]+)<\/code>/)?.[1];
      if (token) void login(token);
      else setState({ loginError: "Login dev recusado. O servidor está com PARROT_DEV_AUTH=1?" });
    },
    changeServer: (url: string) => {
      setState({ serverUrl: url });
      storage.saveServerUrl(url);
    },
  };
};
