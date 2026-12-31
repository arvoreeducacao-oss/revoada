import { useId, useState, type ReactNode } from "react";
import { GoogleLogo } from "@phosphor-icons/react";
import { giveUpLogin } from "../lib/api";
import { useSignIn } from "../lib/sign-in";
import { useAppState } from "../lib/store";

const Card = ({ platform, title, children, below }: { platform: string; title: string; children: ReactNode; below?: ReactNode }) => (
  <main className={`rv rv-entry platform-${platform}`}>
    <div className="rv-entry-centre">
      <section className="rv-entry-card">
        <span className="rv-entry-name"><span className="rv-seal" aria-hidden="true" />Revoada</span>
        <h1>{title}</h1>
        {children}
      </section>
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
    <Card
      platform={platform}
      title="Entre na Revoada"
      below={
        <>
          <button type="button" className="rv-quiet" aria-expanded={open} onClick={() => setTrouble((shown) => !shown)} data-testid="login-trouble">Não consegue entrar?</button>
          <Trouble signIn={signIn} open={open} />
        </>
      }
    >
      {signIn.loginError ? <p className="rv-entry-error" role="alert">{signIn.loginError}</p> : <p role="status">{signIn.waiting ? "Termine no navegador que abriu." : signIn.hint || "\u00a0"}</p>}
      <button type="button" className="rv-btn primary wide" onClick={signIn.withGoogle} data-testid="login-google">
        <GoogleLogo size={18} weight="bold" />
        {signIn.waiting ? "Abrir de novo" : "Entrar com Google"}
      </button>
    </Card>
  );
};

export const Opening = ({ platform }: { platform: string }) => {
  const { phase, loginError } = useAppState();
  if (!loginError) {
    return (
      <main className={`rv rv-entry rv-opening platform-${platform}`}>
        <span className="rv-seal large" role="status" aria-label="Abrindo a Revoada" />
      </main>
    );
  }
  return (
    <Card platform={platform} title="A Revoada não abriu">
      <p className="rv-entry-error" role="alert">{loginError}</p>
      {phase === "connecting" && <button type="button" className="rv-btn wide" onClick={giveUpLogin} data-testid="give-up-login">Voltar para o login</button>}
    </Card>
  );
};
