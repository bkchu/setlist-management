import { useState } from "react";
import type { FormEvent } from "react";
import { SignInLinkRequest } from "@/components/auth/sign-in-link-request";
import { CenteredPage } from "@/components/layout/centered-page";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInvite, useEnterOrganization, useInviteLookup } from "@/hooks/use-invite";
import { getErrorMessage } from "@/lib/error-message";
import type { InviteLookup } from "@/server/services/invites";

type EmailInviteLookup = Extract<InviteLookup, { status: "ready"; kind: "email" }>;

const ASK_FOR_NEW_INVITE = "Ask the person who invited you for a new invite.";

/** The one-tap form for an emailed invite; it asks for a name only when the invite has none and the address has no account. */
function AcceptInviteForm({
  token,
  invite,
  onRefused,
}: {
  token: string;
  invite: EmailInviteLookup;
  onRefused: () => void;
}) {
  const enterOrganization = useEnterOrganization();
  const [name, setName] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [failure, setFailure] = useState<string>();

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setIsJoining(true);
    setFailure(undefined);

    try {
      const accepted = await acceptInvite({ token, name: name.trim() || undefined });

      await enterOrganization({
        ...accepted,
        message: `You joined ${invite.organizationName}`,
      });
    } catch (error) {
      setFailure(getErrorMessage(error, "Couldn't accept the invite"));
      setIsJoining(false);
      // The invite may have been used, cancelled or expired since the page loaded; asking again shows which.
      onRefused();
    }
  };

  return (
    <CenteredPage
      title={`Join ${invite.organizationName}`}
      description={`${invite.inviterName} invited you`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {invite.needsName ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-name">Your name</Label>
            <Input
              id="invite-name"
              autoComplete="name"
              autoFocus
              required
              maxLength={100}
              value={name}
              onChange={(changeEvent) => setName(changeEvent.target.value)}
            />
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="text-label text-coral">
            {failure}
          </p>
        ) : null}
        <Button type="submit" disabled={isJoining} className="w-full">
          {isJoining ? "Joining" : `Join ${invite.organizationName}`}
        </Button>
        <p className="text-center text-label text-fg-dim">
          You'll be signed in as {invite.maskedEmail}
        </p>
      </form>
    </CenteredPage>
  );
}

/** Shows what an invite secret opens: the join form, or a plain sentence on why it can no longer be used. */
function InviteView({
  token,
  lookup,
  onRefused,
}: {
  token: string;
  lookup: InviteLookup;
  onRefused: () => void;
}) {
  switch (lookup.status) {
    case "ready":
      if (lookup.kind !== "email") {
        return <CenteredPage title="This invite isn't active" description={ASK_FOR_NEW_INVITE} />;
      }

      return <AcceptInviteForm token={token} invite={lookup} onRefused={onRefused} />;

    case "accepted":
      return (
        <CenteredPage
          title="You've already joined"
          description="This invite has been used. Enter your email and we'll send you a link to sign in."
        >
          <SignInLinkRequest />
        </CenteredPage>
      );

    case "expired":
      return <CenteredPage title="This invite has expired" description={ASK_FOR_NEW_INVITE} />;

    case "not_found":
      return <CenteredPage title="This invite isn't active" description={ASK_FOR_NEW_INVITE} />;
  }
}

/** The page an emailed invite opens. Loading it only reads the invite; joining takes a tap, so a mail scanner that opens the link spends nothing. */
function InvitePage({ token }: { token: string }) {
  const lookup = useInviteLookup(token);

  if (lookup.isPending) {
    return <LoadingScreen />;
  }

  if (lookup.isError) {
    return (
      <CenteredPage
        title="Couldn't load this invite"
        description="Check your connection and open the link again."
      />
    );
  }

  return <InviteView token={token} lookup={lookup.data} onRefused={() => void lookup.refetch()} />;
}

export { InvitePage };
