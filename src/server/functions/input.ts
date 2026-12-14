import { z } from "zod";
import { ServerFnError } from "@/lib/server-fn-error";

const idSchema = z.string().min(1);

/**
 * Builds a server function validator that rejects bad input as an `invalid` error naming the first problem.
 * A schema handed straight to `.validator()` would instead throw the raw issue list as a JSON string.
 */
function parseInput<Schema extends z.ZodTypeAny>(schema: Schema) {
  return (input: z.input<Schema>): z.output<Schema> => {
    const parsed = schema.safeParse(input);

    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const field = issue.path.join(".") || "input";

      throw new ServerFnError("invalid", `Invalid ${field}: ${issue.message}`);
    }

    return parsed.data;
  };
}

export { idSchema, parseInput };
