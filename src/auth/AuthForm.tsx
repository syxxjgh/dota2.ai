import React, { useEffect, useState } from 'react';
import { useLang } from '../coach/ui';
import { AuthApiError } from './api';
import { useAuth } from './AuthContext';
import { AUTH_TXT, mapAuthError } from './authText';

interface AuthFormProps {
  onSuccess?: () => void;
  showClose?: boolean;
  onClose?: () => void;
}

export const AuthForm: React.FC<AuthFormProps> = ({ onSuccess, showClose = false, onClose }) => {
  const { lang, L } = useLang();
  const { login, register, sendCode } = useAuth();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [steamInput, setSteamInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendingRegCode, setSendingRegCode] = useState(false);
  const [regCooldown, setRegCooldown] = useState(0);

  useEffect(() => {
    if (regCooldown <= 0) return undefined;
    const t = setTimeout(() => setRegCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [regCooldown]);

  const handleSendRegCode = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError(mapAuthError(new AuthApiError(400, 'invalid_email', ''), lang));
      return;
    }
    setSendingRegCode(true);
    try {
      const res = await sendCode({ email: email.trim(), purpose: 'register', lang });
      setRegCooldown(res.retryAfterSec || 60);
      setInfo(L(AUTH_TXT.codeSent));
    } catch (err) {
      if (err instanceof AuthApiError && err.code === 'code_cooldown' && err.retryAfterSec) {
        setRegCooldown(err.retryAfterSec);
      }
      setError(mapAuthError(err, lang));
    } finally {
      setSendingRegCode(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        await login(username, password);
      } else {
        await register({ username, email, code, password, steamId: steamInput });
      }
      setPassword('');
      setCode('');
      onSuccess?.();
    } catch (err) {
      setError(mapAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="cx-auth-head">
        <div className="cx-auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={tab === 'login' ? 'is-on' : ''}
            onClick={() => { setTab('login'); setError(null); setInfo(null); }}
          >
            {L(AUTH_TXT.loginTab)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            className={tab === 'register' ? 'is-on' : ''}
            onClick={() => { setTab('register'); setError(null); setInfo(null); }}
          >
            {L(AUTH_TXT.registerTab)}
          </button>
        </div>
        {showClose && onClose && (
          <button type="button" className="cx-auth-close" aria-label={L(AUTH_TXT.close)} onClick={onClose}>✕</button>
        )}
      </div>
      <form className="cx-auth-form" onSubmit={handleAuthSubmit}>
        <label className="cx-auth-field">
          <span>{tab === 'login' ? L(AUTH_TXT.loginLabel) : L(AUTH_TXT.username)}</span>
          <input
            type="text"
            required
            autoFocus
            autoComplete="username"
            placeholder={tab === 'login' ? L(AUTH_TXT.loginPlaceholder) : L(AUTH_TXT.usernameHint)}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        {tab === 'register' && (
          <>
            <div className="cx-auth-field">
              <span>{L(AUTH_TXT.emailLabel)}</span>
              <div className="cx-auth-inline">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={L(AUTH_TXT.emailPlaceholder)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  type="button"
                  className="cx-auth-code-btn"
                  disabled={sendingRegCode || regCooldown > 0}
                  onClick={handleSendRegCode}
                >
                  {sendingRegCode ? L(AUTH_TXT.sendingCode) : regCooldown > 0 ? `${regCooldown}s` : L(AUTH_TXT.sendCode)}
                </button>
              </div>
            </div>
            <label className="cx-auth-field">
              <span>{L(AUTH_TXT.codeLabel)}</span>
              <input
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder={L(AUTH_TXT.codePlaceholder)}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
          </>
        )}
        <label className="cx-auth-field">
          <span>{L(AUTH_TXT.password)}</span>
          <input
            type="password"
            required
            autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            placeholder={L(AUTH_TXT.passwordHint)}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {tab === 'register' && (
          <label className="cx-auth-field">
            <span>{L(AUTH_TXT.steamLabel)}</span>
            <input
              type="text"
              placeholder={L(AUTH_TXT.steamPlaceholder)}
              value={steamInput}
              onChange={(e) => setSteamInput(e.target.value)}
            />
          </label>
        )}
        {info && <p className="cx-auth-ok">{info}</p>}
        {error && <p className="cx-err cx-auth-err" role="alert">{error}</p>}
        <button type="submit" className="cx-auth-submit" disabled={busy}>
          {tab === 'login' ? L(AUTH_TXT.submitLogin) : L(AUTH_TXT.submitRegister)}
        </button>
      </form>
    </>
  );
};
