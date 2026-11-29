import type { Lang } from '../coach/ui';
import { AuthApiError } from './api';

export const AUTH_TXT = {
  signInBtn: { en: 'Sign in', zh: '登录 / 注册', ru: 'Войти' },
  loginTab: { en: 'Sign in', zh: '登录', ru: 'Вход' },
  registerTab: { en: 'Register', zh: '注册', ru: 'Регистрация' },
  gateTitle: { en: 'Sign in required', zh: '请先登录或注册', ru: 'Требуется вход' },
  gateDesc: {
    en: 'Create an account with email verification or sign in to access match reviews and AI coaching.',
    zh: '本站需要注册并登录后才能使用战绩查询、录像复盘与 AI 教练功能。',
    ru: 'Войдите или зарегистрируйтесь с подтверждением email, чтобы пользоваться разбором матчей.',
  },
  checkingSession: { en: 'Checking session…', zh: '正在检查登录状态…', ru: 'Проверка сессии…' },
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

export function mapAuthError(err: unknown, lang: Lang): string {
  if (!(err instanceof AuthApiError)) {
    return lang === 'zh' ? '网络错误，请稍后重试' : 'Network error, please try again';
  }
  if (err.code === 'code_cooldown' && err.retryAfterSec) {
    return lang === 'zh' ? `发送太频繁，请 ${err.retryAfterSec} 秒后再试` : `Please wait ${err.retryAfterSec}s before resending.`;
  }
  const map: Record<string, { en: string; zh: string; ru: string }> = {
    auth_required: { en: 'Please sign in to continue.', zh: '请先登录后继续。', ru: 'Пожалуйста, войдите.' },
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
