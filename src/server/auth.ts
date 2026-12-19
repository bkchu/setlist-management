import { devSignInPlugin } from "@/server/dev-sign-in-plugin";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { magicLink } from "better-auth/plugins/magic-link";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Database } from "@/db/client";
import * as schema from "@/db/schema";
import { authAdvanced, createAuthPlugins } from "./auth-shape";
import { sendEmail } from "./email";
import { SIGN_IN_LINK_TTL_MINUTES, buildSignInLinkEmail } from "./email-templates";
import { invitePlugin } from "./invite-plugin";

// The previous auth provider's minimum. Raising it would lock out migrated users at their next password change.
const MIN_PASSWORD_LENGTH = 6;

/**
 * Accounts migrated from the previous auth provider keep their bcrypt hash ("$2a$", "$2b$" or "$2y$" prefix).
 * Anything else was written by Better Auth and uses its scrypt format.
 */
async function verifyAnyPassword({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> {
  if (hash.startsWith("$2")) {
    return bcrypt.compare(password, hash);
  }

  return verifyPassword({ hash, password });
}

function createSocialProviders() {
  const providers: Record<string, { clientId: string; clientSecret: string }> = {};

  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.google = {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    };
  }

  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.github = {
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    };
  }

  return providers;
}

/**
 * Emails a link to the app's own sign-in page, which signs the person in when they press its button.
 * The plugin's own URL would sign in on a plain GET, and mail scanners that open every link would spend it first.
 */
function createSignInLinkPlugin(database: Database) {
  return magicLink({
    storeToken: "hashed",
    expiresIn: SIGN_IN_LINK_TTL_MINUTES * 60,
    disableSignUp: true,
    sendMagicLink: async ({ email, url, token }) => {
      const [account] = await database
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(sql`lower(${schema.user.email})`, email.toLowerCase()))
        .limit(1);

      // Sign-up is off for these links, so a link sent to an unknown address could never work.
      if (!account) {
        return;
      }

      const link = new URL("/login/link", url);

      link.searchParams.set("token", token);

      await sendEmail(buildSignInLinkEmail({ to: email, link: link.toString() }));
    },
  });
}

function createAuth(database: Database) {
  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(database, { provider: "pg", schema }),
    advanced: authAdvanced,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      password: { hash: hashPassword, verify: verifyAnyPassword },
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Reset your Sunday Setlist password",
          text: `Use this link to choose a new password:\n\n${url}\n\nIf you didn't ask for this, ignore this email.`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Confirm your Sunday Setlist email",
          text: `Use this link to confirm your email and sign in:\n\n${url}\n\nIf you didn't create an account, ignore this email.`,
        });
      },
    },
    socialProviders: createSocialProviders(),
    account: {
      // Lets a Google or GitHub sign-in attach to the migrated user with the same email.
      accountLinking: { enabled: true, trustedProviders: ["google", "github"] },
    },
    plugins: createAuthPlugins(
      invitePlugin(database),
      createSignInLinkPlugin(database),
      devSignInPlugin(),
    ),
  });
}

type Auth = ReturnType<typeof createAuth>;

let authPromise: Promise<Auth> | undefined;

function getAuth(): Promise<Auth> {
  authPromise ??= getDb().then(createAuth);

  return authPromise;
}

function resetAuthForTests() {
  authPromise = undefined;
}

export { createAuth, getAuth, resetAuthForTests, verifyAnyPassword };
export type { Auth };
