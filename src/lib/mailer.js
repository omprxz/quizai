import nodemailer from 'nodemailer';
import { getEnv } from '@/lib/env';
import logger from '@/lib/logger';

/**
 * Send transactional emails via configured SMTP transport.
 * In development/test without SMTP credentials, returns simulated delivery
 * metadata without failing so local flows remain testable.
 */
export async function sendMail({ to, subject, text, html }) {
  const env = getEnv();

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    if (env.NODE_ENV === 'production') {
      throw new Error('SMTP is not configured in production.');
    }
    logger.warn('SMTP not configured; email delivery skipped in dev/test', {
      to,
      subject,
    });
    return { delivered: false, simulated: true };
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 465),
    secure: Number(env.SMTP_PORT || 465) === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });

  const info = await transporter.sendMail({
    from: env.SMTP_FROM || env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, messageId: info.messageId };
}
