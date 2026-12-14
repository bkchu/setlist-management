/** A sign-in the server refused because the email is not verified yet; it has already emailed a new verification link. */
class EmailNotVerifiedError extends Error {
  constructor() {
    super("Your email isn't verified yet. We sent you a new verification link.");
    this.name = "EmailNotVerifiedError";
  }
}

export { EmailNotVerifiedError };
