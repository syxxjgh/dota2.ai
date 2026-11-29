import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../coach/ui';
import { AuthApiError } from './api';
import { useAuth } from './AuthContext';
import { AuthForm } from './AuthForm';
import { AUTH_TXT, mapAuthError } from './authText';
import './auth.css';

export const AccountControls: React.FC = () => {
  const { lang, L } = useLang();
  const { user, loading, logout, sendCode, bindEmail, bindSteam } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [editingEmail, setEditingEmail] = useState(false);
  const [bindEmailValue, setBindEmailValue] = useState('');
  const [bindEmailCode, setBindEmailCode] = useState('');
  const [sendingBindCode, setSendingBindCode] = useState(false);
  const [bindCooldown, setBindCooldown] = useState(0);
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const [emailErr, setEmailErr] = useState<string | null>(null);

  const [bindValue, setBindValue] = useState('');
  const [bindMsg, setBindMsg] = useState<string | null>(null);
  const [bindErr, setBindErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bindCooldown <= 0) return undefined;
    const t = setTimeout(() => setBindCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [bindCooldown]);

  useEffect(() => {
    if (menuOpen && user) {
      setBindValue(user.steamAccountId ?? '');
      setBindMsg(null);
      setBindErr(null);
      setEditingEmail(false);
      setBindEmailValue(user.email ?? '');
      setBindEmailCode('');
      setEmailMsg(null);
      setEmailErr(null);
    }
  }, [menuOpen, user]);

  useEffect(() => {
    if (!menuOpen && !modalOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setModalOpen(false);
      }
    };
    const onPointer = (e: MouseEvent) => {
      if (menuOpen && popRef.current && !popRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menuOpen, modalOpen]);

  const handleSendBindCode = async () => {
    setEmailErr(null);
    setEmailMsg(null);
    if (!bindEmailValue.trim()) {
      setEmailErr(mapAuthError(new AuthApiError(400, 'invalid_email', ''), lang));
      return;
    }
    setSendingBindCode(true);
    try {
      const res = await sendCode({ email: bindEmailValue.trim(), purpose: 'bind_email', lang });
      setBindCooldown(res.retryAfterSec || 60);
      setEmailMsg(L(AUTH_TXT.codeSent));
    } catch (err) {
      if (err instanceof AuthApiError && err.code === 'code_cooldown' && err.retryAfterSec) {
        setBindCooldown(err.retryAfterSec);
      }
      setEmailErr(mapAuthError(err, lang));
    } finally {
      setSendingBindCode(false);
    }
  };

  const handleBindEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailErr(null);
    setEmailMsg(null);
    setBusy(true);
    try {
      await bindEmail(bindEmailValue.trim(), bindEmailCode.trim());
      setEmailMsg(L(AUTH_TXT.emailSavedOk));
      setBindEmailCode('');
      setEditingEmail(false);
    } catch (err) {
      setEmailErr(mapAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleBind = async (e: React.FormEvent) => {
    e.preventDefault();
    setBindErr(null);
    setBindMsg(null);
    setBusy(true);
    try {
      await bindSteam(bindValue.trim() || null);
      setBindMsg(L(AUTH_TXT.savedOk));
    } catch (err) {
      setBindErr(mapAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;

  if (!user) {
    return (
      <>
        <button
          type="button"
          className="cx-auth-btn"
          onClick={() => setModalOpen(true)}
        >
          {L(AUTH_TXT.signInBtn)}
        </button>
        {modalOpen && (
          <div className="cx-auth-backdrop" role="presentation" onClick={() => setModalOpen(false)}>
            <div className="cx-auth-modal" role="dialog" aria-modal="true" aria-label={L(AUTH_TXT.signInBtn)} onClick={(e) => e.stopPropagation()}>
              <AuthForm showClose onClose={() => setModalOpen(false)} onSuccess={() => setModalOpen(false)} />
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div ref={popRef} className="cx-auth-wrap">
      <button type="button" className="cx-auth-pill" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
        <span className="cx-auth-dot" aria-hidden="true" />
        <span>{user.username}</span>
      </button>
      {menuOpen && (
        <div className="cx-popover cx-auth-pop" role="dialog" aria-label={user.username}>
          <div className="cx-auth-section">
            <div className="cx-auth-row-head">
              <p className="cx-eyebrow">{L(AUTH_TXT.accountEmail)}</p>
              {!editingEmail && (
                <button type="button" className="cx-linkbtn" onClick={() => { setEditingEmail(true); setEmailErr(null); setEmailMsg(null); }}>
                  {user.email ? L(AUTH_TXT.changeEmailBtn) : L(AUTH_TXT.bindEmailBtn)}
                </button>
              )}
            </div>
            {!editingEmail ? (
              <p className="cx-auth-steam-info">
                {user.email ? <code>{user.email}</code> : <span className="cx-muted">{L(AUTH_TXT.emailNotBound)}</span>}
              </p>
            ) : (
              <form className="cx-auth-bind" onSubmit={handleBindEmailSubmit}>
                <div className="cx-auth-inline">
                  <input
                    type="email"
                    required
                    placeholder={L(AUTH_TXT.emailPlaceholder)}
                    value={bindEmailValue}
                    onChange={(e) => setBindEmailValue(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cx-auth-code-btn"
                    disabled={sendingBindCode || bindCooldown > 0}
                    onClick={handleSendBindCode}
                  >
                    {sendingBindCode ? L(AUTH_TXT.sendingCode) : bindCooldown > 0 ? `${bindCooldown}s` : L(AUTH_TXT.sendCode)}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={L(AUTH_TXT.codePlaceholder)}
                  value={bindEmailCode}
                  onChange={(e) => setBindEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
                <div className="cx-auth-bind-actions">
                  <button type="submit" className="cx-auth-submit" disabled={busy}>{L(AUTH_TXT.saveEmail)}</button>
                  <button type="button" className="cx-linkbtn" onClick={() => setEditingEmail(false)}>{L(AUTH_TXT.cancel)}</button>
                </div>
              </form>
            )}
            {emailErr && <p className="cx-err cx-auth-err" role="alert">{emailErr}</p>}
            {emailMsg && <p className="cx-auth-ok">{emailMsg}</p>}
          </div>

          <div className="cx-auth-section cx-auth-section-sep">
            <p className="cx-eyebrow">{L(AUTH_TXT.boundSteam)}</p>
            {user.steamAccountId ? (
              <p className="cx-auth-steam-info">
                <code>{user.steamAccountId}</code>
                {user.steamId64 && <span className="cx-muted"> ({user.steamId64})</span>}
              </p>
            ) : (
              <p className="cx-muted">{L(AUTH_TXT.notBound)}</p>
            )}
            <form className="cx-auth-bind" onSubmit={handleBind}>
              <input
                type="text"
                placeholder={L(AUTH_TXT.steamPlaceholder)}
                value={bindValue}
                onChange={(e) => setBindValue(e.target.value)}
              />
              <div className="cx-auth-bind-actions">
                <button type="submit" className="cx-auth-submit" disabled={busy}>{L(AUTH_TXT.bindAction)}</button>
                {user.steamAccountId && (
                  <button
                    type="button"
                    className="cx-linkbtn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setBindErr(null);
                      try { await bindSteam(null); setBindValue(''); setBindMsg(L(AUTH_TXT.savedOk)); }
                      catch (err) { setBindErr(mapAuthError(err, lang)); }
                      finally { setBusy(false); }
                    }}
                  >
                    {L(AUTH_TXT.unbindAction)}
                  </button>
                )}
              </div>
              {bindErr && <p className="cx-err cx-auth-err" role="alert">{bindErr}</p>}
              {bindMsg && <p className="cx-auth-ok">{bindMsg}</p>}
            </form>
          </div>

          <div className="cx-auth-foot">
            {user.steamAccountId && (
              <Link to={`/p/${user.steamAccountId}?lang=${lang}`} onClick={() => setMenuOpen(false)}>
                {L(AUTH_TXT.myGames)}
              </Link>
            )}
            <button
              type="button"
              className="cx-linkbtn"
              onClick={async () => { await logout(); setMenuOpen(false); }}
            >
              {L(AUTH_TXT.logout)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
