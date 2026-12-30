import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '@a1/core/env';

export type MailMessage = { to: string; subject: string; text: string };
export type SendMail = (message: MailMessage) => Promise<void>;

/**
 * Mail through SMTP when SMTP_HOST is set; otherwise (local development)
 * the message is written to the console instead of being sent.
 */
export function createMailer(env: Env): SendMail {
  if (!env.SMTP_HOST) {
    return async (message) => {
      console.log('[mail] (console only, SMTP_HOST not set)\nTo: %s\nSubject: %s\n\n%s', message.to, message.subject, message.text);
    };
  }
  const transport: Transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });
  return async (message) => {
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
  };
}

/** The one template P0 needs: a temporary password from HR or an Admin. */
export function temporaryPasswordMail(input: {
  to: string;
  name: string;
  temporaryPassword: string;
  signInUrl: string;
}): MailMessage {
  return {
    to: input.to,
    subject: 'Your A1 360 temporary password',
    text: [
      `Hello ${input.name},`,
      '',
      'An A1 360 account has been set up for you, or your password was reset.',
      '',
      `Temporary password: ${input.temporaryPassword}`,
      `Sign in at: ${input.signInUrl}`,
      '',
      'You will be asked to choose your own password when you sign in.',
      'If you did not expect this email, tell HR or an Admin.',
    ].join('\n'),
  };
}
