import { format } from "date-fns";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/organization/confirm-action";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/error-message";
import type { TeamMember } from "@/server/services/team";

/** Lists the team; `onRemove` is given only to an owner, and never offers to remove the person looking at it. */
function MemberList({
  members,
  currentUserId,
  onRemove,
}: {
  members: TeamMember[];
  currentUserId: string;
  onRemove?: (member: TeamMember) => Promise<unknown>;
}) {
  const handleRemove = (member: TeamMember) => {
    onRemove?.(member).then(
      () => toast.success(`${member.name} was removed`),
      (error: unknown) => toast.error(getErrorMessage(error, "Couldn't remove this member")),
    );
  };

  return (
    <ul className="border-t border-hairline">
      {members.map((member) => (
        <li
          key={member.userId}
          className="flex min-h-11 items-center gap-3 border-b border-hairline px-2 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-body text-fg">
              {member.name}
              {member.userId === currentUserId ? <span className="text-fg-dim"> (you)</span> : null}
            </p>
            <p className="truncate text-label text-fg-muted">{member.email}</p>
          </div>
          {member.role === "owner" ? (
            <span className="shrink-0 rounded-sm border border-hairline px-1.5 py-0.5 text-label text-fg-muted">
              Owner
            </span>
          ) : null}
          <span className="hidden shrink-0 font-mono text-label text-fg-dim sm:inline">
            {format(new Date(member.joinedAt), "MMM d, yyyy")}
          </span>
          {onRemove && member.userId !== currentUserId ? (
            <ConfirmAction
              title={`Remove ${member.name}?`}
              description="They lose access to this team's setlists and songs right away. You can invite them again later."
              confirmLabel="Remove"
              onConfirm={() => handleRemove(member)}
            >
              <Button variant="ghost" size="sm" className="shrink-0">
                Remove
              </Button>
            </ConfirmAction>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export { MemberList };
