import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { authAdvanced, createAuthPlugins } from "../src/server/auth-shape";

// Read only by `npm run auth:schema` to regenerate src/db/auth-schema.ts.
export const auth = betterAuth({
  database: drizzleAdapter(drizzle(), { provider: "pg" }),
  advanced: authAdvanced,
  emailAndPassword: { enabled: true },
  plugins: createAuthPlugins(),
});
