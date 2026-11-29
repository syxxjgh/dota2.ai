import React from 'react';
import { useLang, type Lang } from '../coach/ui';
import { useAuth } from './AuthContext';
import { AuthForm } from './AuthForm';
import { AUTH_TXT } from './authText';
import './auth.css';

const LANG_OPTIONS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'EN' },
  { id: 'zh', label: '中文' },
  { id: 'ru', label: 'RU' },
];

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { lang, setLang, L } = useLang();
  const { user, loading, authRequired } = useAuth();

  if (loading) {
    return (
      <div className="cx-auth-gate">
        <div className="cx-auth-gate-card cx-auth-gate-loading">
          <div className="cx-auth-gate-brand">dota2.ai</div>
          <p className="cx-muted">{L(AUTH_TXT.checkingSession)}</p>
        </div>
      </div>
    );
  }

  if (authRequired && !user) {
    return (
      <div className="cx-auth-gate">
        <div className="cx-auth-gate-card" role="main" aria-label={L(AUTH_TXT.gateTitle)}>
          <div className="cx-auth-gate-top">
            <div className="cx-auth-gate-brand">dota2.ai</div>
            <div className="cx-auth-gate-langs" role="group" aria-label="Language">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={lang === opt.id ? 'is-on' : ''}
                  onClick={() => setLang(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <h1 className="cx-auth-gate-title">{L(AUTH_TXT.gateTitle)}</h1>
          <p className="cx-auth-gate-desc">{L(AUTH_TXT.gateDesc)}</p>
          <AuthForm />
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
