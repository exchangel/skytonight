// mail through gmail. it needs an app password, see docs/setup.md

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
