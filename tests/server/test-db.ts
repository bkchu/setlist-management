import { createLocalDatabase } from "@/db/local";
import { setDbForTests } from "@/db/client";
import type { Database } from "@/db/client";
import { createAuth, resetAuthForTests } from "@/server/auth";
import type { Auth } from "@/server/auth";
import { setEmailSenderForTests } from "@/server/email";

type TestContext = { database: Database; auth: Auth };

/** A fresh in-memory Postgres with every migration applied, wired in as the app database; emails go nowhere until a test sets its own sender. */
async function createTestContext(): Promise<TestContext> {
  const database = await createLocalDatabase("memory");

  setDbForTests(database);
  resetAuthForTests();
  setEmailSenderForTests(async () => {});

  return { database, auth: createAuth(database) };
}

/** Signs a user up with the password "password123" and marks the email verified, so the user can sign in at once. */
async function createTestUser(
  auth: Auth,
  email: string,
  name = "Test User"
): Promise<{ id: string; email: string; name: string }> {
  const result = await auth.api.signUpEmail({
    body: { email, name, password: "password123" },
  });
  const authContext = await auth.$context;

  await authContext.internalAdapter.updateUser(result.user.id, { emailVerified: true });

  return { id: result.user.id, email: result.user.email, name: result.user.name };
}

export { createTestContext, createTestUser };
export type { TestContext };
