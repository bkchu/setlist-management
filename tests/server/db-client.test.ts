// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { getDb, setDbForTests } from "@/db/client";

describe("getDb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    setDbForTests(undefined);
  });

  it("must survive the database closing an idle connection", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.stubEnv("DATABASE_URL", "postgres://nobody:secret@localhost:1/none");
    setDbForTests(undefined);

    const { $client: pool } = (await getDb()) as unknown as { $client: Pool };

    expect(() => pool.emit("error", new Error("read ETIMEDOUT"), {} as never)).not.toThrow();
    expect(log).toHaveBeenCalledWith("Idle database connection closed:", "read ETIMEDOUT");
  });
});
