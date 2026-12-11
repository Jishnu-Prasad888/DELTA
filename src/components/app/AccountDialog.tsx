import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAccountStore } from '../../store/accountStore';

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { user, serverAvailable, allowSignup, signIn, signOut } = useAccountStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} onClose={onClose} className="popover m-auto w-[min(22rem,calc(100vw-2rem))] p-4 text-[var(--text)] backdrop:bg-black/40">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-semibold">{user ? 'Your account' : mode === 'login' ? 'Sign in' : 'Create an account'}</h2>
        <button className="btn btn-icon" onClick={onClose} title="Close"><X size={15} /></button>
      </div>

      {!serverAvailable ? (
        <p className="text-[var(--muted)] leading-relaxed">
          The DELTA server isn't running, so your work is saved in this browser only. Start it with <code className="font-mono">npm run dev</code> and reload to use accounts.
        </p>
      ) : user ? (
        <>
          <p className="text-[var(--muted)] mb-4">Signed in as <strong className="text-[var(--text)]">{user.username}</strong>. Your circuits and tutor chats are saved to this account.</p>
          <button className="btn btn-outline w-full" disabled={busy} onClick={() => attempt(signOut)}>Sign out</button>
        </>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void attempt(() => signIn(mode, username, password)); }}>
          <label className="flex flex-col gap-1">
            Username or email
            <input className="field" autoComplete="username" required minLength={3} value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            Password
            <input className="field" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 8} value={password} onChange={(e) => setPassword(e.target.value)} />
            {mode === 'register' && <span className="text-[11px] text-[var(--muted)]">At least 8 characters. There is no password reset yet, so keep it safe.</span>}
          </label>
          {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>{mode === 'login' ? 'Sign in' : 'Create account'}</button>
          {allowSignup && (
            <button type="button" className="btn w-full" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
              {mode === 'login' ? 'New here? Create an account' : 'I already have an account'}
            </button>
          )}
          <p className="text-[11px] text-[var(--muted)]">An account is optional. Without one, everything stays in this browser.</p>
        </form>
      )}
    </dialog>
  );
}
