import { toast } from "sonner";
import { ConfirmAction } from "@/components/organization/confirm-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useShareLink, useTeamActions } from "@/hooks/use-team";
import { getErrorMessage } from "@/lib/error-message";

/** The owner's share link: one link for the whole team to pass around, which can be copied, replaced or turned off. */
function ShareLinkRow({ organizationId }: { organizationId: string }) {
  const shareLink = useShareLink(organizationId);
  const { resetShareLink, disableShareLink } = useTeamActions(organizationId);
  const isChanging = resetShareLink.isPending || disableShareLink.isPending;
  const mutationOptions = { onError: (error: Error) => toast.error(getErrorMessage(error)) };

  if (shareLink.isPending) {
    return <Skeleton className="h-[34px] w-full touch:h-11" />;
  }

  if (!shareLink.data) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-title text-fg">Share link</p>
          <p className="text-label text-fg-muted">
            One link for the whole team. Anyone who opens it confirms their email, then joins.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={isChanging}
          onClick={() => resetShareLink.mutate(undefined, mutationOptions)}
        >
          Create share link
        </Button>
      </div>
    );
  }

  const url = `${window.location.origin}/join/${shareLink.data.token}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="share-link">Share link</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="share-link"
          readOnly
          value={url}
          onFocus={(focusEvent) => focusEvent.target.select()}
          className="min-w-0 flex-1 basis-64 font-mono"
        />
        <Button variant="outline" onClick={handleCopy}>
          Copy
        </Button>
        <ConfirmAction
          title="Reset the share link?"
          description="The current link stops working. Anyone you sent it to will need the new one."
          confirmLabel="Reset link"
          onConfirm={() => resetShareLink.mutate(undefined, mutationOptions)}
        >
          <Button variant="ghost" disabled={isChanging}>
            Reset
          </Button>
        </ConfirmAction>
        <ConfirmAction
          title="Turn off the share link?"
          description="The link stops working. People already on the team stay on it."
          confirmLabel="Turn off"
          onConfirm={() => disableShareLink.mutate(undefined, mutationOptions)}
        >
          <Button variant="ghost" disabled={isChanging}>
            Turn off
          </Button>
        </ConfirmAction>
      </div>
      <p className="text-label text-fg-dim">
        Anyone who opens this link confirms their email, then joins. It never expires.
      </p>
    </div>
  );
}

export { ShareLinkRow };
