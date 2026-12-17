import { useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useTeamActions } from "@/hooks/use-team";
import { parseEmailList } from "@/lib/email-list";
import { getErrorMessage } from "@/lib/error-message";
import { cn } from "@/lib/utils";
import type { InviteByEmailResult } from "@/server/services/invites";

type Outcome = InviteByEmailResult["outcome"];

const OUTCOME_LABELS: Record<Outcome, string> = {
  sent: "Invite sent",
  already_member: "Already on the team",
  invalid: "Not a valid email address",
  failed: "Couldn't send, try again",
};

const NEEDS_ANOTHER_TRY: Outcome[] = ["invalid", "failed"];

/** The owner's invite box: several addresses in, one email each out, and a line per address saying what happened. */
function InviteByEmailForm({ organizationId }: { organizationId: string }) {
  const { inviteByEmail } = useTeamActions(organizationId);
  const [text, setText] = useState("");
  const [results, setResults] = useState<InviteByEmailResult[]>([]);

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();

    const emails = parseEmailList(text);

    if (emails.length === 0) {
      return;
    }

    try {
      const answered = await inviteByEmail.mutateAsync(emails);

      setResults(answered);
      // Addresses that need fixing stay in the box so they can be corrected in place.
      setText(
        answered
          .filter((result) => NEEDS_ANOTHER_TRY.includes(result.outcome))
          .map((result) => result.email)
          .join(", "),
      );
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't send the invites"));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invite-emails">Invite by email</Label>
        <Textarea
          id="invite-emails"
          rows={2}
          className="min-h-[60px] resize-none"
          placeholder="amy@example.com, ben@example.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          onChange={(changeEvent) => setText(changeEvent.target.value)}
        />
        <p className="text-label text-fg-dim">
          Separate addresses with commas, spaces or new lines. Each person gets one email with a
          link that signs them in.
        </p>
      </div>
      <div>
        <Button type="submit" disabled={inviteByEmail.isPending || !text.trim()}>
          {inviteByEmail.isPending ? "Sending" : "Send invites"}
        </Button>
      </div>
      {results.length > 0 ? (
        <ul role="status" className="border-t border-hairline">
          {results.map((result) => (
            <li
              key={result.email}
              className="flex items-baseline justify-between gap-3 border-b border-hairline px-2 py-2"
            >
              <span className="min-w-0 truncate text-body text-fg">{result.email}</span>
              <span
                className={cn(
                  "shrink-0 text-label",
                  NEEDS_ANOTHER_TRY.includes(result.outcome) ? "text-coral" : "text-fg-muted",
                )}
              >
                {OUTCOME_LABELS[result.outcome]}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

export { InviteByEmailForm };
