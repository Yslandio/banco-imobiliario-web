import { useRef, useState } from 'react';
import { useOnlineStore } from '../store/onlineStore';

// ---------------------------------------------------------------------------
// Painel "Online" da tela de configuração: criar sala ou entrar com código.
// O endpoint do servidor é opcional (padrão localhost:2567 / VITE_COLYSEUS_URL).
// ---------------------------------------------------------------------------

const NAME_KEY = 'bi-online-name';
const URL_KEY = 'bi-online-url';

function load(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // opcional
  }
}

export function OnlineSetupPanel() {
  const status = useOnlineStore((s) => s.status);
  const errorMessage = useOnlineStore((s) => s.errorMessage);
  const createRoom = useOnlineStore((s) => s.createRoom);
  const joinRoom = useOnlineStore((s) => s.joinRoom);

  const [name, setName] = useState(() => load(NAME_KEY));
  const [url, setUrl] = useState(() => load(URL_KEY));
  const [code, setCode] = useState('');
  const [nameError, setNameError] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const busy = status === 'connecting';

  // Nome obrigatório nos dois caminhos (criar OU entrar) — sem fallback
  // silencioso: evita o usuário virar "Jogador" na mesa sem entender por quê.
  const requireName = (): boolean => {
    if (name.trim()) return true;
    setNameError(true);
    nameRef.current?.focus();
    return false;
  };

  const doCreate = () => {
    if (busy || !requireName()) return;
    save(NAME_KEY, name);
    save(URL_KEY, url);
    void createRoom(name, url.trim() || undefined);
  };

  const doJoin = () => {
    if (busy || !requireName()) return;
    save(NAME_KEY, name);
    save(URL_KEY, url);
    void joinRoom(code, name, url.trim() || undefined);
  };

  const inputStyle = {
    background: 'var(--paper)',
    borderWidth: 2,
    borderStyle: 'solid',
    borderColor: 'var(--edge)',
    color: 'var(--ink)',
  } as const;

  return (
    <div className="space-y-4">
      <div>
        <label className="hud-label">Seu nome</label>
        <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-soft)' }}>
          Usado ao criar <b>ou</b> entrar em uma sala
        </div>
        <input
          ref={nameRef}
          className="mt-1 w-full rounded-xl px-3 py-2 font-semibold outline-none"
          style={{ ...inputStyle, borderColor: nameError ? 'var(--red)' : 'var(--edge)' }}
          value={name}
          maxLength={20}
          placeholder="Ex.: Ana"
          onChange={(e) => {
            setName(e.target.value);
            if (nameError && e.target.value.trim()) setNameError(false);
          }}
        />
        {nameError && (
          <div className="mt-1 text-xs font-extrabold" style={{ color: 'var(--red)' }}>
            Digite seu nome para continuar
          </div>
        )}
      </div>

      <button
        className="btn-game btn-red w-full text-lg"
        disabled={busy}
        onClick={doCreate}
        title="Criar uma sala e receber um código de convite"
      >
        {busy ? 'Conectando…' : '➕ Criar sala'}
      </button>

      <div className="flex items-center gap-2">
        <span className="h-px flex-1" style={{ background: 'var(--edge)' }} />
        <span className="text-xs font-bold" style={{ color: 'var(--ink-faint)' }}>
          ou entre em uma sala
        </span>
        <span className="h-px flex-1" style={{ background: 'var(--edge)' }} />
      </div>

      <div className="flex gap-2">
        <input
          className="w-full rounded-xl px-3 py-2 font-mono text-lg font-black uppercase outline-none"
          style={{ ...inputStyle, letterSpacing: '0.25em' }}
          value={code}
          maxLength={5}
          placeholder="CÓDIGO"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') doJoin();
          }}
        />
        <button
          className="btn-game btn-emerald shrink-0 px-4 text-lg"
          disabled={busy || code.trim().length === 0}
          onClick={doJoin}
          title="Entrar na sala pelo código"
        >
          Entrar
        </button>
      </div>

      <details className="text-sm">
        <summary
          className="cursor-pointer font-bold"
          style={{ color: 'var(--ink-soft)' }}
        >
          Servidor (opcional)
        </summary>
        <input
          className="mt-2 w-full rounded-xl px-3 py-2 font-semibold outline-none"
          style={inputStyle}
          value={url}
          placeholder="http://localhost:2567"
          onChange={(e) => setUrl(e.target.value)}
        />
      </details>

      {busy && (
        <div
          className="rounded-xl p-2 text-center text-sm font-bold"
          style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
        >
          Conectando ao servidor…
        </div>
      )}
      {status === 'error' && errorMessage && (
        <div
          className="rounded-xl p-2 text-center text-sm font-bold"
          style={{ background: '#fdecea', color: '#b3261e', border: '2px solid #b3261e33' }}
        >
          {errorMessage}
        </div>
      )}
    </div>
  );
}