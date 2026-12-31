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

/**
 * Sent when HR or an Admin opens an account. It never contains the password:
 * the temporary password is handed over in person or by phone (Palm Nova's rule).
 */
export function accountCreatedMail(input: {
  to: string;
  name: string;
  roleNames: string[];
  staffId: string | null;
  createdBy: string;
  signInUrl: string;
}): MailMessage {
  return {
    to: input.to,
    subject: 'An A1 360 account has been created for you',
    text: [
      `Hello ${input.name},`,
      '',
      `${input.createdBy} has created an A1 360 account for you.`,
      '',
      `Sign-in email: ${input.to}`,
      `Role: ${input.roleNames.join(', ') || 'none yet'}`,
      ...(input.staffId ? [`Staff ID: ${input.staffId}`] : []),
      `Sign in at: ${input.signInUrl}`,
      '',
      'Your temporary password will be given to you in person or by phone. It is never sent by email.',
      'You will be asked to choose your own password when you first sign in.',
      'If you did not expect this email, tell HR or an Admin.',
    ].join('\n'),
  };
}

/** The daily list of people who have not checked in (attendance_absence_email_at). */
export function absenceMail(input: { to: string; name: string; day: string; people: { name: string; staffId: string }[]; appUrl: string }): MailMessage {
  return {
    to: input.to,
    subject: `Not checked in yet today (${input.day}): ${input.people.length}`,
    text: [
      `Hello ${input.name},`,
      '',
      `These people had not checked in by now today, ${input.day}, and have no holiday or leave recorded:`,
      '',
      ...input.people.map((p) => `- ${p.name} (${p.staffId})`),
      '',
      'If someone is on leave, working off-site or forgot to scan, record it as a correction:',
      `${input.appUrl.replace(/\/+$/, '')}/hr/attendance`,
      '',
      'This email is sent once a day on working days. HR or the CEO can change the time or switch it off in Settings → Policy.',
    ].join('\n'),
  };
}
