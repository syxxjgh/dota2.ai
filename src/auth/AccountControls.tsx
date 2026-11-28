import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang, type Lang } from '../coach/ui';
import { AuthApiError } from './api';
import { useAuth } from './AuthContext';
import './auth.css';

const TXT = {
  signInBtn: { en: 'Sign in', zh: '登录 / 注册', ru: 'Войти' },
  loginTab: { en: 'Sign in', zh: '登录', ru: 'Вход' },
  registerTab: { en: 'Register', zh: '注册', ru: 'Регистрация' },
  username: { en: 'Username', zh: '用户名', ru: 'Имя пользователя' },
  usernameHint: { en: '3–32 chars: letters, numbers, _ . -', zh: '3–32 位字母、数字或 _ . -', ru: '3–32 символа: буквы, цифры, _ . -' },
  password: { en: 'Password', zh: '密码', ru: 'Пароль' },
  passwordHint: { en: 'At least 6 characters', zh: '至少 6 位字符', ru: 'Минимум 6 символов' },
  steamLabel: { en: 'Steam ID / Friend code (optional)', zh: '绑定 SteamID / 好友码（可选）', ru: 'Steam ID / код друга (необязательно)' },
  steamPlaceholder: { en: 'Friend code, SteamID64, or profile link', zh: '好友代码、SteamID64 或个人主页链接', ru: 'Код друга, SteamID64 или ссылка' },
  submitLogin: { en: 'Sign in', zh: '登录', ru: 'Войти' },
  submitRegister: { en: 'Create account', zh: '注册并登录', ru: 'Создать аккаунт' },
  boundSteam: { en: 'Bound Steam', zh: '已绑定 Steam', ru: 'Привязанный Steam' },
  notBound: { en: 'Not bound yet', zh: '暂未绑定 SteamID', ru: 'Не привязан' },
  bindAction: { en: 'Save SteamID', zh: '保存绑定', ru: 'Сохранить' },
  unbindAction: { en: 'Unbind', zh: '解绑', ru: 'Отвязать' },
  myGames: { en: 'My recent matches →', zh: '查看我的近期战绩 →', ru: 'Мои недавние игры →' },
  logout: { en: 'Sign out', zh: '退出登录', ru: 'Выйти' },
  savedOk: { en: 'SteamID updated', zh: 'SteamID 已更新', ru: 'SteamID обновлён' },
  close: { en: 'Close', zh: '关闭', ru: 'Закрыть' },
};

function mapAuthError(err: unknown, lang: Lang): string {
  if (!(err instanceof AuthApiError)) {
    return lang === 'zh' ? '网络错误，请稍后重试' : 'Network error, please try again';
  }
  const map: Record<string, { en: string; zh: string; ru: string }> = {
    invalid_username: { en: 'Username must be 3–32 chars (letters, numbers, _ . -).', zh: '用户名需为 3–32 位字母、数字或 _ . -', ru: 'Имя: 3–32 символа (буквы, цифры, _ . -).' },
    invalid_password: { en: 'Password must be at least 6 characters.', zh: '密码至少需要 6 位字符。', ru: 'Пароль должен быть не менее 6 символов.' },
    username_taken: { en: 'That username is already taken.', zh: '该用户名已被注册。', ru: 'Это имя уже занято.' },
    invalid_credentials: { en: 'Incorrect username or password.', zh: '用户名或密码错误。', ru: 'Неверное имя пользователя или пароль.' },
    invalid_steam_id: { en: 'Invalid Steam friend code or SteamID64.', zh: 'SteamID 或好友码格式无效。', ru: 'Неверный SteamID или код друга.' },
    steam_vanity_unsupported: { en: 'Custom Steam /id/ URLs are not supported; paste your friend code or SteamID64.', zh: '不支持自定义 /id/ 链接，请粘贴好友代码或 64 位 SteamID。', ru: 'Ссылки /id/ не поддерживаются; введите код друга или SteamID64.' },
  };
  return map[err.code]?.[lang] ?? err.message;
}

export const AccountControls: React.FC = () => {
  const { lang, L } = useLang();
  const { user, loading, login, register, logout, bindSteam } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [steamInput, setSteamInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [bindValue, setBindValue] = useState('');
  const [bindMsg, setBindMsg] = useState<string | null>(null);
  const [bindErr, setBindErr] = useState<string | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (menuOpen && user) {
      setBindValue(user.steamAccountId ?? '');
      setBindMsg(null);
      setBindErr(null);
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

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        await login(username, password);
      } else {
        await register(username, password, steamInput);
      }
      setModalOpen(false);
      setPassword('');
    } catch (err) {
      setError(mapAuthError(err, lang));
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
      setBindMsg(L(TXT.savedOk));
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
          onClick={() => { setError(null); setModalOpen(true); }}
        >
          {L(TXT.signInBtn)}
        </button>
        {modalOpen && (
          <div className="cx-auth-backdrop" role="presentation" onClick={() => setModalOpen(false)}>
            <div className="cx-auth-modal" role="dialog" aria-modal="true" aria-label={L(TXT.signInBtn)} onClick={(e) => e.stopPropagation()}>
              <div className="cx-auth-head">
                <div className="cx-auth-tabs" role="tablist">
                  <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'is-on' : ''} onClick={() => { setTab('login'); setError(null); }}>
                    {L(TXT.loginTab)}
                  </button>
                  <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'is-on' : ''} onClick={() => { setTab('register'); setError(null); }}>
                    {L(TXT.registerTab)}
                  </button>
                </div>
                <button type="button" className="cx-auth-close" aria-label={L(TXT.close)} onClick={() => setModalOpen(false)}>✕</button>
              </div>
              <form className="cx-auth-form" onSubmit={handleAuthSubmit}>
                <label className="cx-auth-field">
                  <span>{L(TXT.username)}</span>
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="username"
                    placeholder={L(TXT.usernameHint)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </label>
                <label className="cx-auth-field">
                  <span>{L(TXT.password)}</span>
                  <input
                    type="password"
                    required
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    placeholder={L(TXT.passwordHint)}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                {tab === 'register' && (
                  <label className="cx-auth-field">
                    <span>{L(TXT.steamLabel)}</span>
                    <input
                      type="text"
                      placeholder={L(TXT.steamPlaceholder)}
                      value={steamInput}
                      onChange={(e) => setSteamInput(e.target.value)}
                    />
                  </label>
                )}
                {error && <p className="cx-err cx-auth-err" role="alert">{error}</p>}
                <button type="submit" className="cx-auth-submit" disabled={busy}>
                  {tab === 'login' ? L(TXT.submitLogin) : L(TXT.submitRegister)}
                </button>
              </form>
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
          <p className="cx-eyebrow">{L(TXT.boundSteam)}</p>
          {user.steamAccountId ? (
            <p className="cx-auth-steam-info">
              <code>{user.steamAccountId}</code>
              {user.steamId64 && <span className="cx-muted"> ({user.steamId64})</span>}
            </p>
          ) : (
            <p className="cx-muted">{L(TXT.notBound)}</p>
          )}
          <form className="cx-auth-bind" onSubmit={handleBind}>
            <input
              type="text"
              placeholder={L(TXT.steamPlaceholder)}
              value={bindValue}
              onChange={(e) => setBindValue(e.target.value)}
            />
            <div className="cx-auth-bind-actions">
              <button type="submit" className="cx-auth-submit" disabled={busy}>{L(TXT.bindAction)}</button>
              {user.steamAccountId && (
                <button
                  type="button"
                  className="cx-linkbtn"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setBindErr(null);
                    try { await bindSteam(null); setBindValue(''); setBindMsg(L(TXT.savedOk)); }
                    catch (err) { setBindErr(mapAuthError(err, lang)); }
                    finally { setBusy(false); }
                  }}
                >
                  {L(TXT.unbindAction)}
                </button>
              )}
            </div>
            {bindErr && <p className="cx-err cx-auth-err" role="alert">{bindErr}</p>}
            {bindMsg && <p className="cx-auth-ok">{bindMsg}</p>}
          </form>
          <div className="cx-auth-foot">
            {user.steamAccountId && (
              <Link to={`/p/${user.steamAccountId}?lang=${lang}`} onClick={() => setMenuOpen(false)}>
                {L(TXT.myGames)}
              </Link>
            )}
            <button
              type="button"
              className="cx-linkbtn"
              onClick={async () => { await logout(); setMenuOpen(false); }}
            >
              {L(TXT.logout)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
