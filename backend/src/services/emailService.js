import nodemailer from 'nodemailer';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

let transporter;

function isConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.MAIL_FROM) || env.NODE_ENV === 'development';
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
  if (!isConfigured()) {
    throw ApiError.internal(
      'Email service is not configured. Please set SMTP_HOST, SMTP_USER, SMTP_PASS, and MAIL_FROM.'
    );
  }

  if (!transporter) {
    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.MAIL_FROM) {
      transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
    } else if (env.NODE_ENV === 'development') {
      console.log('No SMTP credentials found. Generating Ethereal email test account...');
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    }
  }

  return transporter;
}

export const emailService = {
  isConfigured,

  async sendPasswordResetCode({ to, name, code }) {
    const displayName = name || 'there';
    const safeDisplayName = escapeHtml(displayName);
    const transport = await getTransporter();

    const info = await transport.sendMail({
      from: env.MAIL_FROM || '"LearnifyX Local" <test@learnifyx.local>',
      to,
      subject: 'Your LearnifyX password reset code',
      text:
        `Hi ${displayName},\n\n` +
        `Your LearnifyX password reset code is ${code}.\n\n` +
        'This code expires in 15 minutes. If you did not request it, you can ignore this email.',
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
          <p>Hi ${safeDisplayName},</p>
          <p>Your LearnifyX password reset code is:</p>
          <p style="font-size: 28px; font-weight: 700; letter-spacing: 6px; margin: 16px 0;">${code}</p>
          <p>This code expires in 15 minutes.</p>
          <p>If you did not request it, you can ignore this email.</p>
        </div>
      `,
    });

    if (env.NODE_ENV === 'development' && nodemailer.getTestMessageUrl(info)) {
      console.log('==================================================');
      console.log(`Test Email Sent (Password Reset Code: ${code})`);
      console.log('Preview URL: ' + nodemailer.getTestMessageUrl(info));
      console.log('==================================================');
    }
  },
};
