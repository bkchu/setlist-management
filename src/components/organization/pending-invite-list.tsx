import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTeamActions } from "@/hooks/use-team";
import { getErrorMessage } from "@/lib/error-message";
import type { EmailInvite } from "@/server/services/invites";

/** Lists the invites nobody has accepted yet, each with a way to email it again or cancel it. */
function PendingInviteList({
  organizationId,
  invites,
}: {
  organizationId: string;
  invites: EmailInvite[];
}) {
  const { resendInvite, cancelInvite } = useTeamActions(organizationId);
  const isChanging = resendInvite.isPending || cancelInvite.isPending;

  return (
    <ul className="border-t border-hairline">
      {invites.map((invite) => (
        <li
          key={invite.id}
          className="flex min-h-11 items-center gap-2 border-b border-hairline px-2 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-body text-fg">{invite.email}</p>
            {new Date(invite.expiresAt).getTime() <= Date.now() ? (
              <p className="text-label text-coral">Expired. Resend to give it another 14 days.</p>
            ) : (
              <p className="text-label text-fg-muted">
                Sent {format(new Date(invite.sentAt), "MMM d")}, expires{" "}
                {format(new Date(invite.expiresAt), "MMM d")}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            disabled={isChanging}
            onClick={() =>
              resendInvite.mutate(invite.id, {
                onSuccess: () => toast.success(`Invite sent to ${invite.email} again`),
                onError: (error) => toast.error(getErrorMessage(error)),
              })
            }
          >
            Resend
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            disabled={isChanging}
            onClick={() =>
              cancelInvite.mutate(invite.id, {
                onSuccess: () => toast.success(`Invite to ${invite.email} cancelled`),
                onError: (error) => toast.error(getErrorMessage(error)),
              })
            }
          >
            Cancel
          </Button>
        </li>
      ))}
    </ul>
  );
}

export { PendingInviteList };
