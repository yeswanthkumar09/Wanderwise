function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapEditorialLayout({ title, preheader, bodyHtml }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#F5F2E9;font-family:Manrope,Arial,sans-serif;color:#242A27;">
    <span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</span>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E3E6E0;border-radius:18px;overflow:hidden;">
      <tr>
        <td style="background:#173F35;color:#F5F2E9;padding:24px 28px;">
          <p style="margin:0;font-size:20px;font-weight:700;letter-spacing:0.01em;">Wanderwise</p>
          <p style="margin:4px 0 0;font-size:12px;color:#DDE8D9;">Smart Travel Planning &amp; Editorial Discovery</p>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          ${bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:18px 28px;background:#FAF8F3;border-top:1px solid #E3E6E0;font-size:12px;color:#78827B;">
          This automated security notice was sent by Wanderwise. If you did not initiate this request, you can safely ignore this message.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildVerificationEmail({ name, code, expiresMinutes }) {
  const safeName = escapeHtml(name);
  const safeCode = escapeHtml(code);
  return {
    subject: 'Verify your Wanderwise email address',
    text: `Hi ${name},\n\nUse this verification code to confirm your Wanderwise email address: ${code}\n\nThis code expires in ${expiresMinutes} minutes.`,
    html: wrapEditorialLayout({
      title: 'Verify your email',
      preheader: `Your Wanderwise verification code is ${code}`,
      bodyHtml: `
        <h1 style="margin:0 0 12px;font-size:22px;color:#173F35;">Confirm your email address</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi ${safeName}, enter the verification code below to activate your Wanderwise account:</p>
        <div style="margin:20px 0;padding:16px;background:#F5F2E9;border:1px solid #E3E6E0;border-radius:12px;text-align:center;">
          <span style="font-size:28px;font-weight:700;letter-spacing:6px;color:#173F35;">${safeCode}</span>
        </div>
        <p style="margin:0;font-size:13px;color:#78827B;">This code expires in ${expiresMinutes} minutes and can only be used once.</p>
      `,
    }),
  };
}

export function buildWelcomeEmail({ name, role, loginUrl }) {
  const safeName = escapeHtml(name);
  const roleCopy =
    role === 'SELLER'
      ? 'Your email is verified. Next, complete provider verification before publishing marketplace listings.'
      : 'Your email is verified and your Wanderwise traveler workspace is ready.';
  return {
    subject: 'Welcome to Wanderwise',
    text: `Hi ${name},\n\n${roleCopy}\n\nSign in here: ${loginUrl}`,
    html: wrapEditorialLayout({
      title: 'Welcome to Wanderwise',
      preheader: 'Your Wanderwise account is now verified',
      bodyHtml: `
        <h1 style="margin:0 0 12px;font-size:22px;color:#173F35;">Welcome to Wanderwise, ${safeName}</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">${escapeHtml(roleCopy)}</p>
        <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:12px 22px;background:#173F35;color:#F5F2E9;text-decoration:none;border-radius:12px;font-size:14px;font-weight:600;">Sign in to Wanderwise</a>
      `,
    }),
  };
}

export function buildPasswordResetEmail({ name, resetUrl, expiresMinutes }) {
  const safeName = escapeHtml(name);
  return {
    subject: 'Reset your Wanderwise password',
    text: `Hi ${name},\n\nA password reset was requested for your Wanderwise account. Open this link within ${expiresMinutes} minutes:\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
    html: wrapEditorialLayout({
      title: 'Reset your password',
      preheader: 'Password reset link for your Wanderwise account',
      bodyHtml: `
        <h1 style="margin:0 0 12px;font-size:22px;color:#173F35;">Reset your password</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">Hi ${safeName}, select the button below to choose a new password. This link expires in ${expiresMinutes} minutes.</p>
        <a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:12px 22px;background:#173F35;color:#F5F2E9;text-decoration:none;border-radius:12px;font-size:14px;font-weight:600;">Reset Password</a>
      `,
    }),
  };
}

export function buildSecurityAlertEmail({ name, eventTitle, eventDetails }) {
  const safeName = escapeHtml(name);
  return {
    subject: `Wanderwise Security Notice: ${eventTitle}`,
    text: `Hi ${name},\n\n${eventTitle}: ${eventDetails}\n\nIf you did not make this change, contact support immediately.`,
    html: wrapEditorialLayout({
      title: eventTitle,
      preheader: eventTitle,
      bodyHtml: `
        <h1 style="margin:0 0 12px;font-size:22px;color:#173F35;">${escapeHtml(eventTitle)}</h1>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Hi ${safeName},</p>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${escapeHtml(eventDetails)}</p>
        <p style="margin:0;font-size:13px;color:#C95B54;font-weight:600;">If you did not perform this action, reset your password immediately.</p>
      `,
    }),
  };
}

export function buildMarketplaceNotificationEmail({
  name,
  subject,
  heading,
  message,
  actionUrl,
  actionLabel = 'Open Wanderwise',
}) {
  const safeName = escapeHtml(name || 'Traveler');
  return {
    subject,
    text: `Hi ${name || 'there'},\n\n${heading}\n${message}\n\n${actionUrl ? `View details: ${actionUrl}` : ''}`,
    html: wrapEditorialLayout({
      title: subject,
      preheader: heading,
      bodyHtml: `
        <h1 style="margin:0 0 12px;font-size:22px;color:#173F35;">${escapeHtml(heading)}</h1>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Hi ${safeName},</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">${escapeHtml(message)}</p>
        ${
          actionUrl
            ? `<a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 22px;background:#173F35;color:#F5F2E9;text-decoration:none;border-radius:12px;font-size:14px;font-weight:600;">${escapeHtml(actionLabel)}</a>`
            : ''
        }
      `,
    }),
  };
}
