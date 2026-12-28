import nodemailer from 'nodemailer';

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function smtpOptions() {
  const user = process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim() || process.env.GMAIL_APP_PASSWORD?.trim();
  const host = process.env.SMTP_HOST?.trim() || (user && pass && /@gmail\.com$/i.test(user) ? 'smtp.gmail.com' : '');
  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || 587);
    return {
      host,
      port,
      secure: port === 465,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 7000,
      auth: { user, pass },
    };
  }
  return null;
}

export function createMailer() {
  const options = smtpOptions();
  return options ? nodemailer.createTransport(options) : null;
}

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() || smtpOptions());
}

export function formatIstDateTime(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const loginDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const loginTime = `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date)} IST`;
  return { loginDate, loginTime };
}

/**
 * Sends an email using Resend API (when RESEND_API_KEY is configured)
 * or Nodemailer SMTP (when SMTP_* / GMAIL_* credentials are configured).
 */
export async function sendEmail({ to, subject, text, html }) {
  const recipient = String(to || '').trim();
  if (!recipient) return { sent: false, provider: 'none', reason: 'Missing recipient email.' };

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const from = process.env.RESEND_FROM?.trim() || process.env.SMTP_FROM?.trim() || 'CivicFix <onboarding@resend.dev>';
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [recipient], subject, text, html }),
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Resend API error (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const data = await resp.json().catch(() => ({}));
    return { sent: true, provider: 'resend', messageId: data.id || null };
  }

  const transporter = createMailer();
  if (transporter) {
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim() || 'noreply@civicfix.example.org';
    const info = await transporter.sendMail({ from, to: recipient, subject, text, html });
    return { sent: true, provider: 'nodemailer', messageId: info?.messageId || null };
  }

  return { sent: false, provider: 'none', reason: 'No RESEND_API_KEY or SMTP credentials configured.' };
}

/**
 * Sends a Google Sign-In confirmation email strictly to Citizen accounts.
 */
export async function sendGoogleLoginEmail({ user, loginAt = new Date(), firstLogin = false }) {
  if (!user || user.role !== 'citizen' || !user.email) {
    return { sent: false, skipped: true, provider: 'none' };
  }
  const { loginDate, loginTime } = formatIstDateTime(loginAt);
  const citizenName = String(user.name || 'Citizen').trim();
  const subject = firstLogin ? 'Welcome to CivicFix!' : 'Welcome back to CivicFix!';
  const intro = firstLogin
    ? 'Report an issue in your neighbourhood, save its tracking ID and follow updates on your dashboard.'
    : 'Visit your dashboard to follow your reports or share a new issue.';
  const text = [
    `Hello ${citizenName},`,
    '',
    subject,
    'You have successfully logged in to CivicFix.',
    intro,
    '',
    `Name: ${citizenName}`,
    `Email: ${user.email}`,
    `Login Date: ${loginDate}`,
    `Login Time: ${loginTime}`,
    '',
    'If this was not you, please review your Google account security immediately.',
  ].join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #dce6e2;border-radius:12px;color:#142f2e;">
      <h2 style="margin:0 0 12px;color:#006856;">${subject}</h2>
      <p style="margin:0 0 14px;">Hello <strong>${escapeHtml(citizenName)}</strong>,</p>
      <p style="margin:0 0 16px;font-size:15px;">You have successfully logged in to CivicFix. ${intro}</p>
      <table style="width:100%;border-collapse:collapse;background:#f4f8f6;border-radius:8px;font-size:13px;">
        <tr><td style="padding:8px 12px;color:#5b706f;">Citizen Name</td><td style="padding:8px 12px;font-weight:600;">${escapeHtml(citizenName)}</td></tr>
        <tr><td style="padding:8px 12px;color:#5b706f;">Registered Email</td><td style="padding:8px 12px;">${escapeHtml(user.email)}</td></tr>
        <tr><td style="padding:8px 12px;color:#5b706f;">Login Date</td><td style="padding:8px 12px;font-weight:600;">${escapeHtml(loginDate)}</td></tr>
        <tr><td style="padding:8px 12px;color:#5b706f;">Login Time (IST)</td><td style="padding:8px 12px;font-weight:600;">${escapeHtml(loginTime)}</td></tr>
      </table>
      <p style="margin:16px 0 0;font-size:12px;color:#5b706f;">If you did not sign in, review your Google account security immediately.</p>
    </div>
  `.trim();

  try {
    return await sendEmail({ to: user.email, subject, text, html });
  } catch {
    console.warn('[Email] Google welcome email could not be delivered.');
    return { sent: false, provider: 'error' };
  }
}

export function sendPasswordResetEmail({ email, code, minutes }) {
  const subject = 'Reset your CivicFix password';
  const instructions = `Enter this code in CivicFix within ${minutes} minutes to set a new password.`;
  const warning = 'Never share this code. If you did not request a reset, ignore this email. Your password has not changed.';
  return sendEmail({
    to: email,
    subject,
    text: [subject, instructions, code, warning].join('\n\n'),
    html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #dce6e2;border-radius:12px;color:#142f2e;">
        <h2 style="color:#006856;">${subject}</h2>
        <p>${instructions}</p>
        <p style="padding:16px;background:#f4f8f6;text-align:center;font-size:30px;letter-spacing:6px;font-weight:bold;">${escapeHtml(code)}</p>
        <p style="font-size:14px;color:#5b706f;">${warning}</p>
      </div>`.trim(),
  });
}
