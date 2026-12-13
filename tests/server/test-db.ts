import { createLocalDatabase } from "@/db/local";
import { setDbForTests } from "@/db/client";
import type { Database } from "@/db/client";
import { createAuth, resetAuthForTests } from "@/server/auth";
import type { Auth } from "@/server/auth";

type TestContext = { database: Database; auth: Auth };

/** A fresh in-memory Postgres with every migration applied, wired in as the app database. */
async function createTestContext(): Promise<TestContext> {
  const database = await createLocalDatabase("memory");

  setDbForTests(database);
  resetAuthForTests();

  return { database, auth: createAuth(database) };
}

async function createTestUser(
  auth: Auth,
  email: string,
  name = "Test User"
): Promise<{ id: string; email: string; name: string }> {
  const result = await auth.api.signUpEmail({
    body: { email, name, password: "password123" },
  });

  return { id: result.user.id, email: result.user.email, name: result.user.name };
}

export { createTestContext, createTestUser };
export type { TestContext };
