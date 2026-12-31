import { useEffect, useRef, useState } from "react";
import { isDoNotDisturb } from "@parrot/shared";
import { useAppState, setState } from "../lib/store";
import { updateStatus } from "../lib/profile";
import { api, logout } from "../lib/api";
import { decodeFile, forgetSound, playBuffer, preloadSound } from "../lib/soundboard";
import { useVoiceState, voice } from "../lib/voice";
import { NOISE_STRENGTH } from "../lib/noise";
import { startCameraPreview, startMicMeter, useDevices, type DeviceKind } from "../lib/devices";
import { setMuteWhileDictating, useMuteWhileDictating } from "../lib/dictation";
import { COMMAND_LABELS, keysOf, onMac, type Command } from "../lib/keys";
import { SHORTCUT_LABELS, acceleratorFromEvent, setShortcut, useShortcuts, type ShortcutAction } from "../lib/shortcuts";
import { checkForUpdate, installUpdate, useUpdateState } from "../lib/update";
import { promptInstall, useInstallHint } from "../lib/pwa";
import { INSTALLER_LABELS, downloadInstaller, useInstallerChoices } from "../lib/installers";
import { ProfileEditor } from "./ProfileEditor";
import { DisplayName } from "./DisplayName";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { AvatarCrop } from "./AvatarCrop";
import { setTheme, useTheme, type ThemeChoice } from "../lib/theme";
import { Backdrop, ModalBox } from "./Motion";

const THEME_OPTIONS: { id: ThemeChoice; label: string; hint: string }[] = [
  { id: "dark", label: "Escuro", hint: "Sala escura, com as cores de quem está nela." },
  { id: "light", label: "Claro", hint: "Papel claro, com as mesmas cores mais suaves." },
  { id: "system", label: "Sincronizar com o computador", hint: "Claro ou escuro, conforme o sistema." },
];

const NOTIFY_KEY = "parrot.notifyMentions";
const NotificationsTab = () => {
  const { me } = useAppState();
  const [pendingDoNotDisturb, setPendingDoNotDisturb] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const doNotDisturb = pendingDoNotDisturb ?? isDoNotDisturb(me);
  const toggleDoNotDisturb = async (next: boolean) => {
    setPendingDoNotDisturb(next);
    setStatusError(null);
    try {
      const updated = await updateStatus({ status: next ? "dnd" : "online" });
      setState((prev) => ({ me: updated, users: { ...prev.users, [updated.id]: updated } }));
    } catch (error) {
      setStatusError((error as Error).message);
    } finally {
      setPendingDoNotDisturb(null);
    }
  };
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(NOTIFY_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const toggle = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(NOTIFY_KEY, next ? "1" : "0");
    } catch {}
    if (next && typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
  };
  return (
    <>
      <h2>Notificações</h2>
      <section className="settings-section">
        <label className="switch-row">
          <input type="checkbox" checked={doNotDisturb} disabled={pendingDoNotDisturb !== null} onChange={(e) => void toggleDoNotDisturb(e.target.checked)} data-testid="do-not-disturb" />
          <span><strong>Não perturbe</strong><small>Sem som nem aviso de menção e sem lembretes da sala. As cutucadas e os sons da chamada continuam. Os outros veem você como ocupado.</small></span>
        </label>
        {statusError && <p className="error">{statusError}</p>}
      </section>
      <section className="settings-section">
        <label className="switch-row">
          <input type="checkbox" checked={on && !doNotDisturb} disabled={doNotDisturb} onChange={(e) => toggle(e.target.checked)} data-testid="notify-mentions" />
          <span><strong>Menções</strong><small>{doNotDisturb ? "Silenciadas enquanto o Não perturbe estiver ligado." : "Som e aviso do sistema quando alguém escreve @você e a Revoada não está na sua frente."}</small></span>
        </label>
      </section>
    </>
  );
};

const AppearanceTab = () => {
  const theme = useTheme();
  return (
    <>
      <h2>Aparência</h2>
      <section className="settings-section">
        <h3>Tema</h3>
        <div className="theme-options" role="radiogroup" aria-label="Tema">
          {THEME_OPTIONS.map((option) => (
            <label key={option.id} className={`theme-option ${theme === option.id ? "on" : ""}`}>
              <input type="radio" name="theme" checked={theme === option.id} onChange={() => setTheme(option.id)} data-testid={`theme-${option.id}`} />
              <span className={`theme-swatch ${option.id}`} aria-hidden="true" />
              <span className="theme-option-text"><strong>{option.label}</strong><small>{option.hint}</small></span>
            </label>
          ))}
        </div>
      </section>
    </>
  );
};

export type SettingsTab = "account" | "profile" | "appearance" | "notifications" | "voice" | "shortcuts" | "roomAudio" | "about";
type Tab = SettingsTab;

const EntranceSoundSection = () => {
  const { entranceSound } = useAppState();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const buffer = await decodeFile(file).catch(() => {
        throw new Error("Não consegui ler esse arquivo como áudio.");
      });
      if (entranceSound) forgetSound(entranceSound.id);
      const { sound } = await api.uploadEntranceSound({ file, volume: entranceSound?.volume ?? 100, durationMs: Math.round(buffer.duration * 1000) });
      setState({ entranceSound: sound });
      void preloadSound(sound.id);
      setStatus("Som de entrada salvo.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async () => {
    if (!entranceSound) return;
    setBusy(true);
    try {
      await api.removeEntranceSound();
      forgetSound(entranceSound.id);
      setState({ entranceSound: null });
      setStatus("Som de entrada removido.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const listen = async () => {
    if (!entranceSound) return;
    playBuffer(`preview:${entranceSound.id}`, await preloadSound(entranceSound.id), entranceSound.volume, { transmit: false, monitor: true });
  };

  return (
    <div className="settings-section entrance-sound">
      <h3>Som de entrada</h3>
      <p className="muted small">Toca pra todo mundo na sala quando você entra. Suba um arquivo (até 8 MB, sem limite de duração) ou escolha um som do soundboard pelo menu ⋯ dele. Na prévia, só você ouve.</p>
      <p data-testid="entrance-status">{entranceSound ? `${entranceSound.emoji} ${entranceSound.name} · ${entranceSound.volume}% · ${(entranceSound.durationMs / 1000).toFixed(1)} s` : "Nenhum som ainda."}</p>
      <div className="row">
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="entrance-pick">{entranceSound ? "Trocar som" : "Escolher som"}</button>
        {entranceSound && <button className="btn" onClick={listen} disabled={busy} data-testid="entrance-listen">Ouvir</button>}
        {entranceSound && <button className="btn danger" onClick={remove} disabled={busy} data-testid="entrance-remove">Remover</button>}
        <input ref={fileRef} type="file" accept="audio/*" onChange={(e) => upload(e.target.files?.[0] ?? null)} data-testid="entrance-file" />
      </div>
      {status && <p className="muted small" data-testid="entrance-feedback">{status}</p>}
    </div>
  );
};

const AccountTab = ({ onCustomize }: { onCustomize: () => void }) => {
  const { me } = useAppState();
  const [name, setName] = useState(me?.name ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setName(me?.name ?? ""), [me?.name]);

  const saveName = async () => {
    try {
      await api.updateMe(name);
      setStatus("Nome salvo.");
    } catch (e) {
      setStatus((e as Error).message);
    }
  };
  const upload = async (blob: Blob) => {
    await api.uploadAvatar(new File([blob], "avatar.webp", { type: "image/webp" }));
    setCropping(null);
    setStatus("Foto atualizada.");
  };

  return (
    <>
      <h2>Minha conta</h2>
      <div className="profile-card">
        <Avatar user={me} size={80} />
        <div className="settings-section" style={{ flex: 1 }}>
          <strong style={{ fontSize: 18 }}>{me ? <DisplayName user={me} /> : null}</strong>
          <span className="muted small">{me?.email}</span>
          <div className="row">
            <button className="btn" onClick={() => fileRef.current?.click()} data-testid="avatar-pick">Trocar foto</button>
            {me?.avatarUrl && <button className="btn" onClick={() => api.removeAvatar().then(() => setStatus("Foto removida."))}>Remover foto</button>}
            <button className="btn" onClick={onCustomize} data-testid="profile-customize">Personalizar perfil</button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { setCropping(e.target.files?.[0] ?? null); e.target.value = ""; }} data-testid="avatar-file" />
          </div>
        </div>
      </div>
      <div className="settings-section">
        <h3>Nome de exibição</h3>
        <div className="row">
          <input value={name} maxLength={32} aria-label="Nome de exibição" onChange={(e) => setName(e.target.value)} data-testid="profile-name" />
          <button className="btn primary" onClick={saveName} disabled={name.trim().length < 2 || name === me?.name} data-testid="profile-save">Salvar</button>
        </div>
        {status && <p className="muted small" data-testid="profile-status">{status}</p>}
      {cropping && <AvatarCrop file={cropping} onCancel={() => setCropping(null)} onDone={upload} />}
      </div>
    </>
  );
};

const DeviceSelect = ({ label, kind, value, onChange, testId }: { label: string; kind: DeviceKind; value: string | null; onChange: (id: string | null) => void; testId: string }) => {
  const devices = useDevices(kind, true);
  return (
    <label className="settings-section">
      <h3>{label}</h3>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} data-testid={testId}>
        <option value="">Padrão do sistema</option>
        {devices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
        ))}
      </select>
    </label>
  );
};

const DictationKey = () => {
  const [active, setActive] = useState<boolean | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.dictationKey().then((said) => setActive(said.active)).catch(() => setActive(false));
  }, []);

  const create = async () => {
    setError(null);
    try {
      const { key: created } = await api.createDictationKey();
      setKey(created);
      setCopied(false);
      setActive(true);
    } catch {
      setError("Não consegui criar a chave. Tente de novo.");
    }
  };

  const remove = async () => {
    setError(null);
    try {
      await api.deleteDictationKey();
      setKey(null);
      setActive(false);
    } catch {
      setError("Não consegui apagar a chave. Tente de novo.");
    }
  };

  const copy = async () => {
    if (!key) return;
    await navigator.clipboard.writeText(key).then(() => setCopied(true)).catch(() => setError("Não consegui copiar. Selecione a chave e copie."));
  };

  return (
    <div className="dictation-app" data-testid="dictation-app">
      <strong className="dictation-app-title">Chave de ditado</strong>
      <p className="muted small">Cole a chave no app em que você dita. Ele avisa a Revoada quando o ditado começa e acaba.</p>
      {key && (
        <>
          <div className="row">
            <code className="dictation-key" data-testid="dictation-key">{key}</code>
            <button className="btn primary" onClick={copy}>{copied ? "Copiada" : "Copiar"}</button>
          </div>
          <p className="muted small">A chave aparece só agora. Se perder, crie outra.</p>
        </>
      )}
      {active !== null && (
        <div className="row">
          <button className="btn" onClick={create} data-testid="dictation-key-create">{active ? "Trocar a chave" : "Criar a chave"}</button>
          {active && <button className="btn" onClick={remove}>Apagar a chave</button>}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
};

const VoiceTab = ({ platform }: { platform: string }) => {
  const muteWhileDictating = useMuteWhileDictating();
  const voiceState = useVoiceState();
  const [level, setLevel] = useState(0);
  const [testing, setTesting] = useState(false);
  const [permission, setPermission] = useState<string | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const [previewOn, setPreviewOn] = useState(false);

  useEffect(() => {
    if (!testing) return;
    let meter: { stop: () => void } | null = null;
    startMicMeter(voiceState.audio.micId ?? undefined, setLevel).then((m) => (meter = m)).catch(() => setTesting(false));
    return () => meter?.stop();
  }, [testing, voiceState.audio.micId]);

  useEffect(() => {
    if (!previewOn || !previewRef.current) return;
    let stop: (() => void) | null = null;
    startCameraPreview(voiceState.audio.cameraId ?? undefined, previewRef.current).then((s) => (stop = s)).catch(() => setPreviewOn(false));
    return () => stop?.();
  }, [previewOn, voiceState.audio.cameraId]);

  useEffect(() => {
    if (platform === "darwin") window.parrot.screenPermission().then(setPermission);
  }, [platform]);

  return (
    <>
      <h2>Voz e vídeo</h2>
      <div className="settings-row">
        <DeviceSelect label="Dispositivo de entrada" kind="audioinput" value={voiceState.audio.micId} onChange={(micId) => voice.setAudioSettings({ micId })} testId="select-mic" />
        <DeviceSelect label="Dispositivo de saída" kind="audiooutput" value={voiceState.audio.speakerId} onChange={(speakerId) => voice.setAudioSettings({ speakerId })} testId="select-speaker" />
      </div>
      <div className="settings-section">
        <h3>Teste do microfone</h3>
        <div className="row">
          <button className="btn" onClick={() => setTesting((v) => !v)} data-testid="mic-test">{testing ? "Parar teste" : "Vamos testar"}</button>
          <div className="meter" style={{ flex: 1 }}><div style={{ width: `${Math.round(level * 100)}%` }} data-testid="mic-level" data-level={level.toFixed(2)} /></div>
        </div>
        <p className="muted small">Fale alguma coisa. A barra mostra o que o microfone capta antes da supressão de ruído.</p>
      </div>
      <div className="settings-section">
        <h3>Supressão de ruído</h3>
        <label className="switch-row">
          <input type="checkbox" checked={voiceState.audio.noiseSuppression} onChange={(e) => voice.setAudioSettings({ noiseSuppression: e.target.checked })} data-testid="toggle-noise" />
          <span><strong>DeepFilterNet3</strong><small>Rede neural que separa a sua voz de teclado, ventoinha, cachorro e conversa ao fundo. Roda na sua máquina, sem mandar áudio pra fora.</small></span>
        </label>
        <label className={`noise-strength ${voiceState.audio.noiseSuppression ? "" : "disabled"}`}>
          <span className="noise-strength-label"><strong>Intensidade</strong><span className="muted small">{voiceState.audio.noiseStrength} dB</span></span>
          <input type="range" min={NOISE_STRENGTH.min} max={NOISE_STRENGTH.max} step={NOISE_STRENGTH.step} value={voiceState.audio.noiseStrength} disabled={!voiceState.audio.noiseSuppression} onChange={(e) => voice.setAudioSettings({ noiseStrength: Number(e.target.value) })} aria-valuetext={`${voiceState.audio.noiseStrength} decibéis`} data-testid="noise-strength" />
          <small className="muted">Quanto mais alto, mais o fundo some. Se a sua voz começar a falhar, abaixe.</small>
        </label>
        <p className="muted small">Cancelamento de eco fica sempre ligado. Com a supressão da Revoada desligada, vale a do sistema.</p>
      </div>
      <div className="settings-section">
        <h3>Áudio espacial</h3>
        <label className="switch-row">
          <input type="checkbox" checked={voiceState.spatialEnabled} onChange={(e) => voice.setSpatialEnabled(e.target.checked)} data-testid="toggle-spatial" />
          <span><strong>Cada voz vem de um lugar</strong><small>Com fone estéreo, cada pessoa da sala soa de um ponto ao seu redor, como numa mesa. Na chamada, o botão da orelha abre a sala pra você arrastar quem fica onde. Só muda o que você ouve.</small></span>
        </label>
        <p className="muted small">Em teste. A live e o soundboard continuam como antes. Se algo soar estranho, desligue aqui.</p>
      </div>
      <div className="settings-section">
        <h3>Ditado</h3>
        <label className="switch-row">
          <input type="checkbox" checked={muteWhileDictating} onChange={(e) => setMuteWhileDictating(e.target.checked)} data-testid="toggle-mute-while-dictating" />
          <span><strong>Silenciar enquanto você dita</strong><small>{platform === "darwin" ? "Vale para o Wispr Flow e para o app que tiver a chave de ditado." : "Vale para o app que tiver a chave de ditado."} A sala não ouve o que você dita. O microfone volta sozinho quando o ditado acaba.</small></span>
        </label>
        <DictationKey />
      </div>
      <EntranceSoundSection />
      <div className="settings-row">
        <DeviceSelect label="Câmera" kind="videoinput" value={voiceState.audio.cameraId} onChange={(cameraId) => voice.setAudioSettings({ cameraId })} testId="select-camera" />
        <div className="settings-section">
          <h3>Prévia</h3>
          <video ref={previewRef} className="camera-preview" muted playsInline style={{ display: previewOn ? "block" : "none" }} />
          <button className="btn" onClick={() => setPreviewOn((v) => !v)} data-testid="camera-preview">{previewOn ? "Fechar prévia" : "Testar câmera"}</button>
        </div>
      </div>
      {platform === "darwin" && (
        <div className="settings-section">
          <h3>Compartilhamento de tela no Mac</h3>
          <div className="permission-box">
            <span>Gravação de tela: <strong>{permission === "granted" ? "permitida" : "ainda não liberada"}</strong></span>
            <p className="muted small">Sem essa permissão o macOS não mostra nenhuma tela nem janela para a Revoada, e o áudio da tela também não vai. Libere a Revoada em Ajustes do Sistema, Privacidade e Segurança, Gravação de Tela e Áudio do Sistema, e reabra o app.</p>
            <div className="row">
              <button className="btn" onClick={() => window.parrot.openScreenPermissionSettings()}>Abrir Ajustes do Sistema</button>
              <button className="btn" onClick={() => window.parrot.screenPermission().then(setPermission)}>Verificar de novo</button>
              {permission !== "granted" && <button className="btn" onClick={() => window.parrot.relaunch()}>Reabrir a Revoada</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const KeybindInput = ({ action, platform }: { action: ShortcutAction; platform: string }) => {
  const { bindings, failed } = useShortcuts();
  const [recording, setRecording] = useState(false);
  const value = bindings[action];
  return (
    <div className="keybind-row">
      <span>{SHORTCUT_LABELS[action]}</span>
      <div
        className={`keybind-input ${recording ? "recording" : ""} ${failed[action] ? "failed" : ""}`}
        tabIndex={0}
        role="button"
        title={failed[action] ? "Outro programa já usa esse atalho" : "Clique e aperte a combinação"}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          if (e.key === "Escape") {
            setRecording(false);
            return;
          }
          const accelerator = acceleratorFromEvent(e.nativeEvent, platform === "darwin");
          if (!accelerator) return;
          setShortcut(action, accelerator);
          setRecording(false);
        }}
        data-testid={`keybind-${action}`}
      >
        {recording ? "Aperte as teclas…" : value ?? "Sem atalho"}
      </div>
      {value && <button className="icon-btn" title="Remover atalho" aria-label={`Remover atalho de ${SHORTCUT_LABELS[action].toLowerCase()}`} onClick={() => setShortcut(action, null)}><Icon name="close" size={16} /></button>}
    </div>
  );
};

const ShortcutsTab = ({ platform }: { platform: string }) => (
  <>
    <h2>Atalhos</h2>
    <div className="settings-section">
      <h3>Na Revoada</h3>
      <dl className="key-list">
        {(Object.keys(COMMAND_LABELS) as Command[]).map((command) => (
          <div key={command}><dt>{COMMAND_LABELS[command]}</dt><dd><kbd>{keysOf(command)}</kbd></dd></div>
        ))}
        <div><dt>Ir para a conversa de cima ou de baixo</dt><dd><kbd>{onMac ? "⌥↑" : "Alt+↑"}</kbd><kbd>{onMac ? "⌥↓" : "Alt+↓"}</kbd></dd></div>
      </dl>
    </div>
    <div className="settings-section">
      <h3>{window.PARROT_WEB ? "Escolhidos por você" : "Em qualquer programa"}</h3>
      <p className="muted small">{window.PARROT_WEB ? "Funcionam com a aba da Revoada aberta na frente." : "Funcionam mesmo com a Revoada em segundo plano. Use uma combinação com Ctrl, Alt ou Shift para não tomar a tecla de outro programa."}</p>
      {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => (
        <KeybindInput key={action} action={action} platform={platform} />
      ))}
    </div>
  </>
);

const RoomAudioTab = () => {
  const voiceState = useVoiceState();
  const { users } = useAppState();
  const others = voiceState.tiles.filter((t) => !t.isLocal);
  return (
    <>
      <h2>Áudio da sala</h2>
      {!voiceState.channelId && <p className="muted">Entre numa sala de voz pra ajustar o volume de cada pessoa.</p>}
      {voiceState.channelId && others.length === 0 && <p className="muted">Só você na sala por enquanto.</p>}
      <div className="settings-section">
        {others.map((tile) => {
          const muted = voiceState.locallyMuted[tile.identity] ?? false;
          const volume = voiceState.participantVolumes[tile.identity] ?? 100;
          const screenMuted = voiceState.screenMuted[tile.identity] ?? false;
          const screenVolume = voiceState.screenVolumes[tile.identity] ?? 100;
          const name = users[tile.identity]?.name ?? tile.name;
          return (
            <div key={tile.identity} className="participant-audio-group">
              <div className="participant-audio" data-testid={`room-audio-${tile.identity}`}>
                <Avatar user={users[tile.identity]} size={32} />
                <span className="participant-name" title={name}>{name}{tile.speaking ? " · falando" : ""}</span>
                <input type="range" min={0} max={200} value={volume} disabled={muted} aria-label={`Volume de ${name}`} onChange={(e) => voice.setParticipantVolume(tile.identity, Number(e.target.value))} />
                <small className="muted participant-volume">{volume}%</small>
                <button className={`btn ${muted ? "primary" : ""}`} onClick={() => voice.setLocallyMuted(tile.identity, !muted)}>{muted ? "Ouvir" : "Silenciar"}</button>
              </div>
              {tile.screenAudio && (
                <div className="participant-audio live" data-testid={`room-screen-audio-${tile.identity}`}>
                  <span className="participant-live-icon" aria-hidden="true"><Icon name="screen" size={18} animate={false} /></span>
                  <span className="participant-name" title={`Live de ${name}`}>Live de {name}</span>
                  <input type="range" min={0} max={200} value={screenVolume} disabled={screenMuted} aria-label={`Volume da live de ${name}`} onChange={(e) => voice.setScreenVolume(tile.identity, Number(e.target.value))} />
                  <small className="muted participant-volume">{screenVolume}%</small>
                  <button className={`btn ${screenMuted ? "primary" : ""}`} onClick={() => voice.setScreenMuted(tile.identity, !screenMuted)}>{screenMuted ? "Ouvir" : "Silenciar"}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="muted small">Isso muda só o que você ouve. Ninguém mais é afetado.</p>
    </>
  );
};

const AboutTab = ({ platform }: { platform: string }) => {
  const update = useUpdateState();
  const hint = useInstallHint();
  const app = useInstallerChoices();
  const { installer } = update;
  const onWeb = window.PARROT_WEB === true;
  const busy = update.status === "checking" || update.status === "downloading";
  const where = platform === "darwin" ? "Mac" : "Linux";
  const statusText = () => {
    switch (update.status) {
      case "unsupported":
        return update.message ?? "Atualização automática só funciona na Revoada instalada, não em modo de desenvolvimento.";
      case "checking":
        return "Procurando versão nova…";
      case "downloading":
        return update.percent > 0 ? `Baixando a Revoada ${update.version}: ${update.percent}%` : `Baixando a Revoada ${update.version}…`;
      case "ready":
        return onWeb ? "Tem uma versão nova. Recarregue pra usar." : `Revoada ${update.version} baixada. Reinicie pra terminar de instalar.`;
      case "error":
        return update.message ?? "Não deu pra atualizar.";
      default:
        return "Você está na versão mais recente. A Revoada confere de novo a cada hora.";
    }
  };
  return (
    <>
      <h2>Sobre a Revoada</h2>
      {!onWeb && (
        <div className="settings-section">
          <h3>Versão instalada</h3>
          <p data-testid="about-version">{update.currentVersion || "—"} · {where}</p>
        </div>
      )}
      {hint !== "none" && (
        <div className="settings-section" data-testid="about-install">
          <h3>Instalar no aparelho</h3>
          {hint === "prompt" ? (
            <>
              <p className="muted">A Revoada ganha ícone na tela de início e abre em janela própria, sem a barra do navegador.</p>
              <button className="btn primary" onClick={() => promptInstall()} data-testid="install-app">Instalar a Revoada</button>
            </>
          ) : (
            <p className="muted">No iPhone e no iPad: toque em Compartilhar, na barra do Safari, e escolha Adicionar à Tela de Início. A Revoada passa a abrir como app.</p>
          )}
        </div>
      )}
      {app && (
        <div className="settings-section" data-testid="about-app">
          <h3>App para o computador</h3>
          <p className="muted">Versão {app.version}. Os atalhos funcionam mesmo com outro programa na frente.</p>
          <div className="row">
            {app.targets.map((target, index) => (
              <button key={target} className={`btn ${index === 0 ? "primary" : ""}`} onClick={() => downloadInstaller(target)} aria-label={`Baixar: ${INSTALLER_LABELS[target]}`} data-testid={`download-${target}`}>
                <Icon name="download" size={18} animate={false} />
                {INSTALLER_LABELS[target]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="settings-section">
        <h3>Atualização</h3>
        <p className={update.status === "error" ? "error" : "muted"} data-testid="update-status" aria-live="polite">{statusText()}</p>
        {update.status === "downloading" && <progress className="update-progress" max={100} value={update.percent} aria-label="Progresso do download" />}
        <div className="row">
          {update.status === "ready" ? (
            <button className="btn primary" onClick={() => installUpdate()} data-testid="update-install">{onWeb ? "Recarregar" : "Reiniciar e atualizar"}</button>
          ) : (
            <button className={`btn ${app ? "" : "primary"}`} onClick={() => checkForUpdate()} disabled={busy || update.status === "unsupported"} data-testid="update-check">
              {busy ? "Aguarde…" : "Verificar atualização"}
            </button>
          )}
          {update.status === "error" && installer && (
            <button className="btn" onClick={() => downloadInstaller(installer)} data-testid="update-download">Baixar instalador</button>
          )}
        </div>
      </div>
    </>
  );
};

const TABS: { id: Tab; label: string; icon: "user" | "smile" | "palette" | "bell" | "mic" | "keyboard" | "speaker" | "info"; section: "geral" | "experiencia" | "fim" }[] = [
  { id: "account", label: "Minha conta", icon: "user", section: "geral" },
  { id: "profile", label: "Perfil", icon: "smile", section: "geral" },
  { id: "voice", label: "Voz e vídeo", icon: "mic", section: "experiencia" },
  { id: "appearance", label: "Aparência", icon: "palette", section: "experiencia" },
  { id: "notifications", label: "Notificações", icon: "bell", section: "experiencia" },
  { id: "shortcuts", label: "Atalhos", icon: "keyboard", section: "experiencia" },
  { id: "roomAudio", label: "Áudio da sala", icon: "speaker", section: "experiencia" },
  { id: "about", label: "Sobre a Revoada", icon: "info", section: "fim" },
];

export const Settings = ({ platform, initialTab = "account", onClose }: { platform: string; initialTab?: Tab; onClose: () => void }) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [detailOpen, setDetailOpen] = useState(initialTab !== "account");
  const openTab = (next: Tab) => {
    setTab(next);
    setDetailOpen(true);
  };
  const [filter, setFilter] = useState("");
  const { me } = useAppState();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement)?.classList?.contains("keybind-input") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const needle = filter.trim().toLowerCase();
  const visible = TABS.filter((t) => !needle || t.label.toLowerCase().includes(needle));
  const item = (t: (typeof TABS)[number]) => (
    <li key={t.id}>
      <button className={`settings-item ${tab === t.id ? "active" : ""}`} onClick={() => openTab(t.id)} data-testid={`settings-tab-${t.id}`}>
        <Icon name={t.icon} size={20} />
        <span>{t.label}</span>
      </button>
    </li>
  );
  const section = (id: (typeof TABS)[number]["section"], label: string | null) => {
    const items = visible.filter((t) => t.section === id);
    if (items.length === 0) return null;
    return (
      <li className="settings-section-nav">
        {label && <h3>{label}</h3>}
        <ul>{items.map(item)}</ul>
      </li>
    );
  };
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <Backdrop className="settings-layer" role="dialog" aria-label="Configurações">
      <ModalBox className={`settings-modal ${detailOpen ? "detail-open" : ""}`}>
        <aside className="settings-sidebar">
          <header className="settings-phone-header">
            <span>Configurações</span>
            <button className="settings-close" onClick={onClose} aria-label="Fechar configurações" data-testid="settings-phone-close"><Icon name="close" size={18} /></button>
          </header>
          <div className="settings-fixed">
            <button className={`settings-item profile ${tab === "account" ? "active" : ""}`} onClick={() => openTab("account")} data-testid="settings-profile">
              <Avatar user={me} size={48} />
              <span className="settings-profile-text"><strong>{me ? <DisplayName user={me} /> : null}</strong><small>Minha conta</small></span>
            </button>
            <label className="settings-search">
              <Icon name="search" size={18} animate={false} />
              <input value={filter} placeholder="Buscar" aria-label="Buscar nas configurações" onChange={(e) => setFilter(e.target.value)} />
            </label>
          </div>
          <nav className="settings-nav">
            <ul>
              {section("geral", null)}
              {section("experiencia", "Experiência")}
              {section("fim", null)}
              {!needle && (
                <li className="settings-section-nav">
                  <ul><li><button className="settings-item destructive" onClick={() => logout()} data-testid="logout"><Icon name="logout" size={20} /><span>Sair da conta</span></button></li></ul>
                </li>
              )}
            </ul>
          </nav>
        </aside>
        <div className="settings-content">
          <header className="settings-content-header">
            <button className="settings-back" onClick={() => setDetailOpen(false)} aria-label="Voltar para as configurações" data-testid="settings-back"><Icon name="arrowLeft" size={18} /></button>
            <span>{current.label}</span>
            <button className="settings-close" onClick={onClose} title="Fechar (Esc)" aria-label="Fechar configurações" data-testid="settings-close"><Icon name="close" size={18} /></button>
          </header>
          <div className="settings-body">
            <div className="settings-panel">
              {tab === "account" && <AccountTab onCustomize={() => openTab("profile")} />}
              {tab === "profile" && me && <ProfileEditor me={me} />}
              {tab === "appearance" && <AppearanceTab />}
              {tab === "notifications" && <NotificationsTab />}
              {tab === "voice" && <VoiceTab platform={platform} />}
              {tab === "shortcuts" && <ShortcutsTab platform={platform} />}
              {tab === "roomAudio" && <RoomAudioTab />}
              {tab === "about" && <AboutTab platform={platform} />}
            </div>
          </div>
        </div>
      </ModalBox>
    </Backdrop>
  );
};
