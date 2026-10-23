import nodemailer from 'nodemailer';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

let transporter;

function isConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.MAIL_FROM);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  return transporter;
}

export const emailService = {
  isConfigured,

  async sendPasswordResetLink({ to, name, resetUrl, expiresInMinutes }) {
    if (!isConfigured()) {
      // Dev-safe stub: with no SMTP settings, outside production, the link goes to the
      // backend console instead of an inbox so the flow can still be completed locally.
      if (env.NODE_ENV !== 'production') {
        console.log('==================================================');
        console.log(`[dev email stub] Password reset link for ${to}:`);
        console.log(resetUrl);
        console.log('Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM to send real email.');
        console.log('==================================================');
        return;
      }
      throw ApiError.internal(
        'Email service is not configured. Please set SMTP_HOST, SMTP_USER, SMTP_PASS, and MAIL_FROM.'
      );
    }

    const displayName = name || 'there';
    const safeDisplayName = escapeHtml(displayName);
    const safeUrl = escapeHtml(resetUrl);
    const transport = await getTransporter();

    await transport.sendMail({
      from: env.MAIL_FROM,
      to,
      subject: 'Reset your LearnifyX password',
      text:
        `Hi ${displayName},\n\n` +
        `Use this link to choose a new LearnifyX password:\n${resetUrl}\n\n` +
        `The link expires in ${expiresInMinutes} minutes and works once. ` +
        'If you did not request it, you can ignore this email.',
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
          <p>Hi ${safeDisplayName},</p>
          <p>Use the button below to choose a new LearnifyX password.</p>
          <p style="margin: 24px 0;">
            <a href="${safeUrl}" style="background: #0f172a; color: #ffffff; padding: 12px 20px; border-radius: 999px; text-decoration: none; font-weight: 600;">Reset password</a>
          </p>
          <p style="font-size: 13px; color: #475569;">Or paste this link into your browser:<br>${safeUrl}</p>
          <p>The link expires in ${expiresInMinutes} minutes and works once.</p>
          <p>If you did not request it, you can ignore this email.</p>
        </div>
      `,
    });
  },
};
