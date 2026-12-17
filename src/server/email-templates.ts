import type { OutgoingEmail } from "./email";

type ActionEmail = {
  to: string;
  subject: string;
  intro: string;
  actionLabel: string;
  link: string;
  footnote: string;
};

const INVITE_TTL_DAYS = 14;
const SIGN_IN_LINK_TTL_MINUTES = 15;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Makes a value safe to place in HTML text or an attribute; names in these emails are typed by users. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/**
 * Builds a one-button email in both plain text and HTML.
 * The HTML sets no page or text color, so a mail client's own light or dark theme decides them and only the button carries a fixed color.
 */
function buildActionEmail(email: ActionEmail): OutgoingEmail {
  const link = escapeHtml(email.link);

  return {
    to: email.to,
    subject: email.subject,
    text: `${email.intro}\n\n${email.actionLabel}:\n${email.link}\n\n${email.footnote}`,
    html: [
      "<div style=\"font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;max-width:480px;margin:0 auto;padding:24px 16px;\">",
      `<p style="margin:0 0 24px;">${escapeHtml(email.intro)}</p>`,
      `<p style="margin:0 0 24px;"><a href="${link}" style="display:inline-block;background-color:#E8AA4E;color:#1A1410;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:6px;">${escapeHtml(email.actionLabel)}</a></p>`,
      `<p style="margin:0 0 24px;font-size:14px;word-break:break-all;">Or open this link:<br><a href="${link}">${link}</a></p>`,
      `<p style="margin:0;font-size:14px;opacity:0.7;">${escapeHtml(email.footnote)}</p>`,
      "</div>",
    ].join(""),
  };
}

/** Builds the email that invites someone to an organization; `link` is the page where they accept. */
function buildInviteEmail(invite: {
  to: string;
  inviterName: string;
  organizationName: string;
  link: string;
}): OutgoingEmail {
  return buildActionEmail({
    to: invite.to,
    subject: `${invite.inviterName} invited you to ${invite.organizationName} on The Sunday Setlist`,
    intro: `${invite.inviterName} invited you to join ${invite.organizationName} on The Sunday Setlist, where the team keeps its setlists and charts.`,
    actionLabel: `Join ${invite.organizationName}`,
    link: invite.link,
    footnote: `This link expires in ${INVITE_TTL_DAYS} days.`,
  });
}

/** Builds the email that signs a returning user in without a password; `link` is the page with the sign-in button. */
function buildSignInLinkEmail(signIn: { to: string; link: string }): OutgoingEmail {
  return buildActionEmail({
    to: signIn.to,
    subject: "Your Sunday Setlist sign-in link",
    intro: "Use this link to sign in to The Sunday Setlist.",
    actionLabel: "Sign in",
    link: signIn.link,
    footnote: `This link expires in ${SIGN_IN_LINK_TTL_MINUTES} minutes and works once. If you didn't ask for it, ignore this email.`,
  });
}

export { INVITE_TTL_DAYS, SIGN_IN_LINK_TTL_MINUTES, buildInviteEmail, buildSignInLinkEmail };
