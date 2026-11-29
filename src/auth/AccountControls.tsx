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
  loginLabel: { en: 'Username or email', zh: '用户名或邮箱', ru: 'Имя пользователя или email' },
  loginPlaceholder: { en: 'Enter username or email', zh: '输入用户名或已绑定邮箱', ru: 'Введите логин или email' },
  username: { en: 'Username', zh: '用户名', ru: 'Имя пользователя' },
  usernameHint: { en: '3–32 chars: letters, numbers, _ . -', zh: '3–32 位字母、数字或 _ . -', ru: '3–32 символа: буквы, цифры, _ . -' },
  emailLabel: { en: 'Email', zh: '邮箱', ru: 'Email' },
  emailPlaceholder: { en: 'you@example.com', zh: '输入邮箱地址', ru: 'you@example.com' },
  codeLabel: { en: '6-digit code', zh: '邮箱验证码', ru: 'Код из письма' },
  codePlaceholder: { en: '6-digit verification code', zh: '输入 6 位数字验证码', ru: '6-значный код' },
  sendCode: { en: 'Send code', zh: '发送验证码', ru: 'Отправить' },
  sendingCode: { en: 'Sending…', zh: '发送中…', ru: 'Отправка…' },
  codeSent: { en: 'Verification code sent (valid for 10 min).', zh: '验证码已发送至邮箱（10 分钟内有效）。', ru: 'Код отправлен (действителен 10 мин).' },
  password: { en: 'Password', zh: '密码', ru: 'Пароль' },
  passwordHint: { en: 'At least 6 characters', zh: '至少 6 位字符', ru: 'Минимум 6 символов' },
  steamLabel: { en: 'Steam ID / Friend code (optional)', zh: '绑定 SteamID / 好友码（可选）', ru: 'Steam ID / код друга (необязательно)' },
  steamPlaceholder: { en: 'Friend code, SteamID64, or profile link', zh: '好友代码、SteamID64 或个人主页链接', ru: 'Код друга, SteamID64 или ссылка' },
  submitLogin: { en: 'Sign in', zh: '登录', ru: 'Войти' },
  submitRegister: { en: 'Create account', zh: '注册并登录', ru: 'Создать аккаунт' },
  accountEmail: { en: 'Account email', zh: '账号邮箱', ru: 'Email аккаунта' },
  emailNotBound: { en: 'No email bound yet', zh: '暂未绑定邮箱', ru: 'Email не привязан' },
  bindEmailBtn: { en: 'Bind email', zh: '绑定邮箱', ru: 'Привязать' },
  changeEmailBtn: { en: 'Change', zh: '更换', ru: 'Изменить' },
  saveEmail: { en: 'Save email', zh: '确认绑定', ru: 'Сохранить email' },
  emailSavedOk: { en: 'Email updated', zh: '邮箱绑定成功', ru: 'Email обновлён' },
  cancel: { en: 'Cancel', zh: '取消', ru: 'Отмена' },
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
  if (err.code === 'code_cooldown' && err.retryAfterSec) {
    return lang === 'zh' ? `发送太频繁，请 ${err.retryAfterSec} 秒后再试` : `Please wait ${err.retryAfterSec}s before resending.`;
  }
  const map: Record<string, { en: string; zh: string; ru: string }> = {
    invalid_username: { en: 'Username must be 3–32 chars (letters, numbers, _ . -).', zh: '用户名需为 3–32 位字母、数字或 _ . -', ru: 'Имя: 3–32 символа (буквы, цифры, _ . -).' },
    invalid_password: { en: 'Password must be at least 6 characters.', zh: '密码至少需要 6 位字符。', ru: 'Пароль должен быть не менее 6 символов.' },
    username_taken: { en: 'That username is already taken.', zh: '该用户名已被注册。', ru: 'Это имя уже занято.' },
    invalid_email: { en: 'Please enter a valid email address.', zh: '请输入有效的邮箱地址。', ru: 'Введите корректный email.' },
    email_taken: { en: 'That email is already bound to an account.', zh: '该邮箱已被其他账号使用。', ru: 'Этот email уже используется.' },
    invalid_code: { en: 'Invalid 6-digit verification code.', zh: '6 位验证码不正确。', ru: 'Неверный 6-значный код.' },
    code_expired: { en: 'Verification code expired; please request a new one.', zh: '验证码已过期，请重新发送。', ru: 'Срок действия кода истёк.' },
    code_too_many_attempts: { en: 'Too many wrong attempts; please request a new code.', zh: '错误次数过多，请重新发送验证码。', ru: 'Слишком много попыток; запросите новый код.' },
    code_cooldown: { en: 'Please wait a moment before requesting another code.', zh: '发送太频繁，请稍后再试。', ru: 'Подождите перед повторной отправкой.' },
    mail_not_configured: { en: 'SMTP mail service is not configured on this server.', zh: '服务端尚未配置邮件发送服务。', ru: 'Почтовый сервис не настроен.' },
    mail_send_failed: { en: 'Failed to send verification email; check address and try again.', zh: '验证码邮件发送失败，请检查邮箱地址或稍后重试。', ru: 'Не удалось отправить письмо.' },
    invalid_credentials: { en: 'Incorrect username/email or password.', zh: '用户名/邮箱或密码错误。', ru: 'Неверный логин или пароль.' },
    invalid_steam_id: { en: 'Invalid Steam friend code or SteamID64.', zh: 'SteamID 或好友码格式无效。', ru: 'Неверный SteamID или код друга.' },
    steam_vanity_unsupported: { en: 'Custom Steam /id/ URLs are not supported; paste your friend code or SteamID64.', zh: '不支持自定义 /id/ 链接，请粘贴好友代码或 64 位 SteamID。', ru: 'Ссылки /id/ не поддерживаются; введите код друга или SteamID64.' },
  };
  return map[err.code]?.[lang] ?? err.message;
}

export const AccountControls: React.FC = () => {
  const { lang, L } = useLang();
  const { user, loading, login, register, logout, sendCode, bindEmail, bindSteam } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (regCooldown <= 0) return undefined;
    const t = setTimeout(() => setRegCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [regCooldown]);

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
      setInfo(L(TXT.codeSent));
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
      setModalOpen(false);
      setPassword('');
      setCode('');
    } catch (err) {
      setError(mapAuthError(err, lang));
    } finally {
      setBusy(false);
    }
  };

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
      setEmailMsg(L(TXT.codeSent));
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
      setEmailMsg(L(TXT.emailSavedOk));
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
          onClick={() => { setError(null); setInfo(null); setModalOpen(true); }}
        >
          {L(TXT.signInBtn)}
        </button>
        {modalOpen && (
          <div className="cx-auth-backdrop" role="presentation" onClick={() => setModalOpen(false)}>
            <div className="cx-auth-modal" role="dialog" aria-modal="true" aria-label={L(TXT.signInBtn)} onClick={(e) => e.stopPropagation()}>
              <div className="cx-auth-head">
                <div className="cx-auth-tabs" role="tablist">
                  <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'is-on' : ''} onClick={() => { setTab('login'); setError(null); setInfo(null); }}>
                    {L(TXT.loginTab)}
                  </button>
                  <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'is-on' : ''} onClick={() => { setTab('register'); setError(null); setInfo(null); }}>
                    {L(TXT.registerTab)}
                  </button>
                </div>
                <button type="button" className="cx-auth-close" aria-label={L(TXT.close)} onClick={() => setModalOpen(false)}>✕</button>
              </div>
              <form className="cx-auth-form" onSubmit={handleAuthSubmit}>
                <label className="cx-auth-field">
                  <span>{tab === 'login' ? L(TXT.loginLabel) : L(TXT.username)}</span>
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="username"
                    placeholder={tab === 'login' ? L(TXT.loginPlaceholder) : L(TXT.usernameHint)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </label>
                {tab === 'register' && (
                  <>
                    <div className="cx-auth-field">
                      <span>{L(TXT.emailLabel)}</span>
                      <div className="cx-auth-inline">
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder={L(TXT.emailPlaceholder)}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                        <button
                          type="button"
                          className="cx-auth-code-btn"
                          disabled={sendingRegCode || regCooldown > 0}
                          onClick={handleSendRegCode}
                        >
                          {sendingRegCode ? L(TXT.sendingCode) : regCooldown > 0 ? `${regCooldown}s` : L(TXT.sendCode)}
                        </button>
                      </div>
                    </div>
                    <label className="cx-auth-field">
                      <span>{L(TXT.codeLabel)}</span>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="one-time-code"
                        placeholder={L(TXT.codePlaceholder)}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                    </label>
                  </>
                )}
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
                {info && <p className="cx-auth-ok">{info}</p>}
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
          <div className="cx-auth-section">
            <div className="cx-auth-row-head">
              <p className="cx-eyebrow">{L(TXT.accountEmail)}</p>
              {!editingEmail && (
                <button type="button" className="cx-linkbtn" onClick={() => { setEditingEmail(true); setEmailErr(null); setEmailMsg(null); }}>
                  {user.email ? L(TXT.changeEmailBtn) : L(TXT.bindEmailBtn)}
                </button>
              )}
            </div>
            {!editingEmail ? (
              <p className="cx-auth-steam-info">
                {user.email ? <code>{user.email}</code> : <span className="cx-muted">{L(TXT.emailNotBound)}</span>}
              </p>
            ) : (
              <form className="cx-auth-bind" onSubmit={handleBindEmailSubmit}>
                <div className="cx-auth-inline">
                  <input
                    type="email"
                    required
                    placeholder={L(TXT.emailPlaceholder)}
                    value={bindEmailValue}
                    onChange={(e) => setBindEmailValue(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cx-auth-code-btn"
                    disabled={sendingBindCode || bindCooldown > 0}
                    onClick={handleSendBindCode}
                  >
                    {sendingBindCode ? L(TXT.sendingCode) : bindCooldown > 0 ? `${bindCooldown}s` : L(TXT.sendCode)}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={L(TXT.codePlaceholder)}
                  value={bindEmailCode}
                  onChange={(e) => setBindEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
                <div className="cx-auth-bind-actions">
                  <button type="submit" className="cx-auth-submit" disabled={busy}>{L(TXT.saveEmail)}</button>
                  <button type="button" className="cx-linkbtn" onClick={() => setEditingEmail(false)}>{L(TXT.cancel)}</button>
                </div>
              </form>
            )}
            {emailErr && <p className="cx-err cx-auth-err" role="alert">{emailErr}</p>}
            {emailMsg && <p className="cx-auth-ok">{emailMsg}</p>}
          </div>

          <div className="cx-auth-section cx-auth-section-sep">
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
          </div>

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
