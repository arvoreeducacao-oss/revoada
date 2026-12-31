import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { GoogleLogo } from "@phosphor-icons/react";
import { giveUpLogin } from "../lib/api";
import { useSignIn } from "../lib/sign-in";
import { useAppState } from "../lib/store";
import { Glows } from "./Backdrop";

const FLOATS = [
  { x: 15, y: 24, size: 148 },
  { x: 84, y: 30, size: 196 },
  { x: 78, y: 80, size: 104 },
  { x: 20, y: 78, size: 220 },
  { x: 64, y: 9, size: 64 },
  { x: 38, y: 94, size: 72 },
];

const Frame = ({ platform, busy, children, below }: { platform: string; busy: boolean; children: ReactNode; below?: ReactNode }) => (
  <main className={`rv rv-entry platform-${platform}`}>
    <div className="rv-art quiet" aria-hidden="true">
      <Glows colors={[]} />
    </div>
    <div className="rv-floats" aria-hidden="true">
      {FLOATS.map((float, index) => <span key={index} style={{ left: `${float.x}%`, top: `${float.y}%`, "--size": `${float.size}px`, "--turn": `${index * -1.7}s` } as CSSProperties} />)}
    </div>
    <div className="rv-entry-centre">
      <div className={`rv-entry-bubble ${busy ? "busy" : ""}`}>
        <span className="rv-seal large" aria-hidden="true" />
        <h1>Revoada</h1>
        {children}
      </div>
      {below}
    </div>
  </main>
);

const Trouble = ({ signIn, open }: { signIn: ReturnType<typeof useSignIn>; open: boolean }) => {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const id = useId();
  if (!open) return null;
  return (
    <div className="rv-trouble rv-glass">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          signIn.withCode(code);
        }}
      >
        <label htmlFor={`${id}-code`}>Código que apareceu no navegador</label>
        <span className="rv-field">
          <input id={`${id}-code`} value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} autoComplete="off" autoFocus={signIn.waiting} data-testid="login-code" />
          <button type="submit" className="rv-btn" disabled={!code.trim()}>Entrar</button>
        </span>
      </form>
      <label htmlFor={`${id}-server`}>Endereço do servidor</label>
      <input id={`${id}-server`} type="url" value={signIn.serverUrl} onChange={(event) => signIn.changeServer(event.target.value)} spellCheck={false} data-testid="login-server" />
      {!signIn.packaged && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void signIn.asDeveloper(email);
          }}
        >
          <label htmlFor={`${id}-email`}>Login dev, sem Google</label>
          <span className="rv-field">
            <input id={`${id}-email`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} data-testid="dev-email" />
            <button type="submit" className="rv-btn" data-testid="dev-login">Entrar</button>
          </span>
        </form>
      )}
    </div>
  );
};

export const Entry = ({ platform }: { platform: string }) => {
  const signIn = useSignIn();
  const [trouble, setTrouble] = useState(false);
  const open = trouble || signIn.waiting;
  return (
    <Frame
      platform={platform}
      busy={false}
      below={
        <>
          <button type="button" className="rv-quiet" aria-expanded={open} onClick={() => setTrouble((shown) => !shown)} data-testid="login-trouble">Não consegue entrar?</button>
          <Trouble signIn={signIn} open={open} />
        </>
      }
    >
      <button type="button" className="rv-btn primary large" onClick={signIn.withGoogle} data-testid="login-google">
        <GoogleLogo size={20} weight="bold" />
        {signIn.waiting ? "Abrir de novo" : "Entrar com Google"}
      </button>
      {signIn.loginError ? <p className="rv-entry-error" role="alert">{signIn.loginError}</p> : <p role="status">{signIn.waiting ? "Termine no navegador que abriu" : signIn.hint || "\u00a0"}</p>}
    </Frame>
  );
};

export const Opening = ({ platform }: { platform: string }) => {
  const { phase, loginError } = useAppState();
  return (
    <Frame platform={platform} busy={!loginError}>
      <p className={loginError ? "rv-entry-error" : ""} role="status">{phase === "boot" ? "Abrindo…" : loginError ?? "Entrando…"}</p>
      {phase === "connecting" && loginError && <button type="button" className="rv-btn" onClick={giveUpLogin} data-testid="give-up-login">Voltar para o login</button>}
    </Frame>
  );
};
