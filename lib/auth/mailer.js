/**
 * Zero-dependency SMTP mailer for 6-digit verification codes using Node's built-in net/tls.
 * Supports implicit TLS (port 465) and STARTTLS (port 587).
 */
import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';

const SMTP_TIMEOUT_MS = 15_000;

function encodeSubject(text) {
  return `=?UTF-8?B?${Buffer.from(String(text), 'utf8').toString('base64')}?=`;
}

function extractAddress(fromHeader) {
  const m = String(fromHeader || '').match(/<([^<>@\s]+@[^<>@\s]+)>/);
  return (m ? m[1] : String(fromHeader || '')).trim();
}

function formatFromHeader(fromHeader) {
  const raw = String(fromHeader || '').trim();
  const m = raw.match(/^(.+?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);
  if (!m) return `<${raw}>`;
  const name = m[1].trim().replace(/^["']|["']$/g, '');
  const addr = m[2].trim();
  return /^[\x20-\x7e]+$/.test(name)
    ? `"${name.replace(/"/g, '\\"')}" <${addr}>`
    : `${encodeSubject(name)} <${addr}>`;
}

function dotStuff(text) {
  return String(text)
    .replace(/\r?\n/g, '\r\n')
    .replace(/(^|\r\n)\./g, '$1..');
}

/**
 * Plain 6-digit verification code email template (text + HTML).
 * @param {{ code: string, purpose: 'register' | 'bind_email', lang?: string, ttlMinutes?: number }} o
 */
export function buildVerificationEmail({ code, purpose, lang = 'zh', ttlMinutes = 10 }) {
  const isZh = lang === 'zh';
  const actionZh = purpose === 'bind_email' ? '绑定 / 更换账号邮箱' : '注册 dota2.ai 账号';
  const actionEn = purpose === 'bind_email' ? 'bind or update your email' : 'register your dota2.ai account';

  const subject = isZh
    ? `dota2.ai 验证码：${code}`
    : `dota2.ai verification code: ${code}`;

  const text = isZh
    ? `你好，\n\n你正在${actionZh}，本次的 6 位验证码为：\n\n${code}\n\n验证码 ${ttlMinutes} 分钟内有效。如非本人操作，请忽略此邮件。\n`
    : `Hello,\n\nYour 6-digit verification code to ${actionEn} is:\n\n${code}\n\nThis code expires in ${ttlMinutes} minutes. If you did not request this, please ignore this email.\n`;

  const html = `<!DOCTYPE html>
<html lang="${isZh ? 'zh-CN' : 'en'}">
<body style="margin:0;padding:24px;background:#0b0e14;color:#eef1f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:460px;margin:0 auto;background:#11151d;border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:24px;">
    <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em;margin-bottom:12px;">dota2<span style="color:#e5ae4e;">.ai</span></div>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#cfd6e0;">
      ${isZh ? `你正在${actionZh}，请使用以下 6 位验证码：` : `Use this 6-digit code to ${actionEn}:`}
    </p>
    <div style="margin:16px 0;padding:14px 18px;border-radius:10px;background:#0a0d12;border:1px solid rgba(229,174,78,0.35);text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#e5ae4e;">
      ${code}
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#8e98a8;">
      ${isZh ? `验证码在 ${ttlMinutes} 分钟内有效。如非本人操作，请忽略此邮件。` : `Valid for ${ttlMinutes} minutes. If you didn't request this, ignore this email.`}
    </p>
  </div>
</body>
</html>`;

  return { subject, text, html };
}

function createSmtpConnection(socket) {
  let buffer = '';
  let closed = false;
  let pending = null;

  function failPending(err) {
    if (pending) {
      const p = pending;
      pending = null;
      p.reject(err);
    }
  }

  function tryDrain() {
    if (!pending) return;
    const lines = buffer.split(/\r?\n/);
    if (!buffer.endsWith('\n')) {
      buffer = lines.pop() ?? '';
    } else {
      buffer = '';
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
    }
    const collected = [...pending.lines];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      collected.push(line);
      const m = line.match(/^(\d{3})([ -])(.*)$/);
      if (m && m[2] === ' ') {
        const rest = lines.slice(i + 1).join('\r\n');
        if (rest) buffer = `${rest}\r\n${buffer}`;
        const p = pending;
        pending = null;
        p.resolve({ code: Number(m[1]), lines: collected, text: collected.join('\n') });
        return;
      }
    }
    pending.lines = collected;
  }

  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    tryDrain();
  };
  const onError = (err) => {
    closed = true;
    failPending(err);
  };
  const onClose = () => {
    closed = true;
    failPending(new Error('SMTP connection closed unexpectedly'));
  };
  const onTimeout = () => {
    closed = true;
    failPending(new Error('SMTP connection timed out'));
    socket.destroy();
  };

  socket.setTimeout(SMTP_TIMEOUT_MS);
  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);
  socket.on('timeout', onTimeout);

  return {
    readReply() {
      if (closed) return Promise.reject(new Error('SMTP socket already closed'));
      return new Promise((resolve, reject) => {
        pending = { resolve, reject, lines: [] };
        tryDrain();
      });
    },
    async command(cmd, expectedCodes) {
      if (closed) throw new Error('SMTP socket already closed');
      const replyPromise = this.readReply();
      socket.write(`${cmd}\r\n`);
      const reply = await replyPromise;
      if (!expectedCodes.includes(reply.code)) {
        throw new Error(`SMTP ${cmd.split(' ')[0]} failed (${reply.code}): ${reply.lines.at(-1) || ''}`);
      }
      return reply;
    },
    async sendData(rawMessage, expectedCodes) {
      if (closed) throw new Error('SMTP socket already closed');
      const replyPromise = this.readReply();
      socket.write(`${dotStuff(rawMessage)}\r\n.\r\n`);
      const reply = await replyPromise;
      if (!expectedCodes.includes(reply.code)) {
        throw new Error(`SMTP DATA failed (${reply.code}): ${reply.lines.at(-1) || ''}`);
      }
      return reply;
    },
    detach() {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
      socket.off('timeout', onTimeout);
    },
    close() {
      if (!closed) {
        closed = true;
        try { socket.end(); } catch {}
      }
    },
  };
}

async function sendViaSmtp({ host, port, secure, user, pass, from, to, subject, text, html, rejectUnauthorized }) {
  let socket = await new Promise((resolve, reject) => {
    const s = secure
      ? tls.connect({ host, port, servername: host, rejectUnauthorized }, () => resolve(s))
      : net.connect({ host, port }, () => resolve(s));
    s.once('error', reject);
  });

  let conn = createSmtpConnection(socket);
  try {
    const greeting = await conn.readReply();
    if (greeting.code !== 220) throw new Error(`Unexpected SMTP greeting (${greeting.code})`);
    await conn.command('EHLO dota2.ai', [250]);

    if (!secure) {
      await conn.command('STARTTLS', [220]);
      conn.detach();
      socket = await new Promise((resolve, reject) => {
        const tlsSock = tls.connect({ socket, servername: host, rejectUnauthorized }, () => resolve(tlsSock));
        tlsSock.once('error', reject);
      });
      conn = createSmtpConnection(socket);
      await conn.command('EHLO dota2.ai', [250]);
    }

    const authToken = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
    await conn.command(`AUTH PLAIN ${authToken}`, [235]);

    const fromAddr = extractAddress(from);
    const toAddr = extractAddress(to);
    await conn.command(`MAIL FROM:<${fromAddr}>`, [250]);
    await conn.command(`RCPT TO:<${toAddr}>`, [250, 251]);
    await conn.command('DATA', [354]);

    const boundary = `----dota2ai_${randomUUID().replace(/-/g, '')}`;
    const domain = fromAddr.split('@')[1] || 'dota2.ai';
    const rawMessage = [
      `From: ${formatFromHeader(from)}`,
      `To: <${toAddr}>`,
      `Subject: ${encodeSubject(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${randomUUID()}@${domain}>`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd(),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(html, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd(),
      '',
      `--${boundary}--`,
    ].join('\r\n');

    await conn.sendData(rawMessage, [250]);
    try { await conn.command('QUIT', [221]); } catch {}
  } finally {
    conn.close();
  }
}

/**
 * @param {Record<string, string | undefined>} [env]
 */
export function createSmtpMailer(env = process.env) {
  const host = String(env.SMTP_HOST || '').trim();
  const parsedPort = Number(env.SMTP_PORT);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 465;
  const secureFlag = String(env.SMTP_SECURE ?? '').trim().toLowerCase();
  const secure = secureFlag ? !(secureFlag === '0' || secureFlag === 'false') : port === 465;
  const user = String(env.SMTP_USER || '').trim();
  const pass = String(env.SMTP_PASS || '');
  const from = String(env.SMTP_FROM || '').trim() || user;
  const rejectFlag = String(env.SMTP_TLS_REJECT_UNAUTHORIZED ?? '').trim().toLowerCase();
  const rejectUnauthorized = !(rejectFlag === '0' || rejectFlag === 'false');
  const configured = Boolean(host && user && pass);

  return {
    configured,
    host,
    port,
    secure,
    user,
    async sendVerificationCode({ to, code, purpose, lang = 'zh' }) {
      if (!configured) throw new Error('SMTP mailer is not configured');
      const { subject, text, html } = buildVerificationEmail({ code, purpose, lang });
      await sendViaSmtp({ host, port, secure, user, pass, from, to, subject, text, html, rejectUnauthorized });
    },
  };
}
