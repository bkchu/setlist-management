type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  /** Sent alongside `text` for mail clients that render HTML; the dev log prints only `text`. */
  html?: string;
};

type EmailSender = (email: OutgoingEmail) => Promise<void>;

const RESEND_ENDPOINT = "https://api.resend.com/emails";

let testSender: EmailSender | undefined;

/**
 * Sends through Resend when RESEND_API_KEY is set. Without it the message is logged, which is how
 * local dev reads verification and password reset links.
 */
async function sendEmail(email: OutgoingEmail): Promise<void> {
  if (testSender) {
    await testSender(email);

    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "The Sunday Setlist <hello@sundaysetlist.bkchu.dev>";

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY is required to send email in production");
    }

    console.info(`[email] to=${email.to} subject=${email.subject}\n${email.text}`);

    return;
  }

  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Email send failed with status ${response.status}`);
  }
}

/** Routes every email to the given function instead of Resend or the log; pass undefined to undo. */
function setEmailSenderForTests(sender: EmailSender | undefined) {
  testSender = sender;
}

export { sendEmail, setEmailSenderForTests };
export type { EmailSender, OutgoingEmail };
