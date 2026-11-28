/**
 * senders.js — E-posta gönderimi (Gmail SMTP).
 *
 * Normal Gmail şifresi değil, "uygulama şifresi" gerekir (Google hesabında 2 adımlı
 * doğrulama açıkken oluşturulur; README'ye bak). Bağlantı 465 portundan TLS ile kurulur.
 */

import nodemailer from 'nodemailer';

export function createMailer({ user, pass }) {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });
  return {
    send: ({ to, subject, text, html }) => transport.sendMail({ from: `SkyTonight <${user}>`, to, subject, text, html }),
    close: () => transport.close(),
  };
}
