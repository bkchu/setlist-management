import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChromeIcon } from "lucide-react";
import { toast } from "sonner";
import { CenteredPage } from "@/components/layout/centered-page";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useEnterOrganization, useInviteLookup } from "@/hooks/use-invite";
import { getErrorMessage } from "@/lib/error-message";
import { getAuthProvidersFn } from "@/server/functions/auth-providers";
import {
  joinWithLinkFn,
  requestInviteFromLinkFn,
} from "@/server/functions/invites";
import type { InviteLookup } from "@/server/services/invites";
import type { User } from "@/types";

type ShareLinkLookup = Extract<InviteLookup, { status: "ready"; kind: "link" }>;
type RequestState =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "sent"; email: string }
  | { step: "failed"; message: string };

const JOIN_AFTER_SIGN_IN_KEY = "join-after-sign-in";

/**
 * Reports once whether this browser just left for Google from this link's own button.
 * A flag in the URL would let anyone's link join a signed-in visitor without a tap, so the flag lives in this tab's session storage.
 */
function takeJoinAfterSignIn(token: string): boolean {
  const isReturning =
    window.sessionStorage.getItem(JOIN_AFTER_SIGN_IN_KEY) === token;

  window.sessionStorage.removeItem(JOIN_AFTER_SIGN_IN_KEY);

  return isReturning;
}

/** Joins the signed-in visitor with one tap, or with none when they just came back from signing in with Google. */
function JoinAsSignedInUser({
  token,
  link,
  user,
}: {
  token: string;
  link: ShareLinkLookup;
  user: User;
}) {
  const enterOrganization = useEnterOrganization();
  const [autoJoin] = useState(() => takeJoinAfterSignIn(token));
  const [isJoining, setIsJoining] = useState(autoJoin);
  const hasAutoJoinedRef = useRef(false);

  const userId = user.id;

  const join = useCallback(async () => {
    setIsJoining(true);

    try {
      const joined = await joinWithLinkFn({ data: { token } });

      await enterOrganization({
        userId,
        organizationId: joined.organizationId,
        message: joined.alreadyMember
          ? `You're already on ${joined.organizationName}`
          : `You joined ${joined.organizationName}`,
      });
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't join the team"));
      setIsJoining(false);
    }
  }, [token, userId, enterOrganization]);

  useEffect(() => {
    if (autoJoin && !hasAutoJoinedRef.current) {
      hasAutoJoinedRef.current = true;
      void join();
    }
  }, [autoJoin, join]);

  return (
    <CenteredPage
      title={`Join ${link.organizationName}`}
      description={`${link.inviterName} invited you`}
    >
      <div className="flex flex-col gap-4">
        <Button onClick={join} disabled={isJoining} className="w-full">
          {isJoining ? "Joining" : `Join ${link.organizationName}`}
        </Button>
        <p className="text-center text-label text-fg-dim">
          Signed in as {user.email}
        </p>
      </div>
    </CenteredPage>
  );
}

/** Takes a signed-out visitor's name and email and sends them the invite email, or hands them to Google when it is set up. */
function RequestInviteForm({
  token,
  link,
}: {
  token: string;
  link: ShareLinkLookup;
}) {
  const { signInWithProvider } = useAuth();
  const { data: providers } = useQuery({
    queryKey: ["authProviders"],
    queryFn: () => getAuthProvidersFn(),
    staleTime: Infinity,
  });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [request, setRequest] = useState<RequestState>({ step: "idle" });

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setRequest({ step: "sending" });

    try {
      await requestInviteFromLinkFn({ data: { token, name, email } });
      setRequest({ step: "sent", email: email.trim() });
    } catch (error) {
      setRequest({
        step: "failed",
        message: getErrorMessage(error, "Couldn't send the email"),
      });
    }
  };

  if (request.step === "sent") {
    return (
      <CenteredPage
        title="Check your email"
        description={`We sent a link to ${request.email}. Open it to join ${link.organizationName}.`}
      />
    );
  }

  return (
    <CenteredPage
      title={`Join ${link.organizationName}`}
      description={`${link.inviterName} invited you`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="join-name">Your name</Label>
          <Input
            id="join-name"
            autoComplete="name"
            required
            maxLength={100}
            value={name}
            onChange={(changeEvent) => setName(changeEvent.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="join-email">Email</Label>
          <Input
            id="join-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(changeEvent) => setEmail(changeEvent.target.value)}
          />
        </div>
        {request.step === "failed" ? (
          <p role="alert" className="text-label text-coral">
            {request.message}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={request.step === "sending"}
          className="w-full"
        >
          {request.step === "sending" ? "Sending" : "Continue"}
        </Button>
        {providers?.google ? (
          <>
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-hairline" />
              <span className="text-label uppercase tracking-wide text-fg-dim">
                Or
              </span>
              <span className="h-px flex-1 bg-hairline" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                window.sessionStorage.setItem(JOIN_AFTER_SIGN_IN_KEY, token);
                signInWithProvider("google", `/join/${token}`);
              }}
            >
              <ChromeIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              Continue with Google
            </Button>
          </>
        ) : null}
        <p className="text-center text-label text-fg-dim">
          We'll email you a link that signs you in. No password needed.
        </p>
      </form>
    </CenteredPage>
  );
}

/** The page a team's share link opens: one tap for someone signed in, name and email for someone who is not. */
function JoinLinkPage({ token }: { token: string }) {
  const { user } = useAuth();
  const lookup = useInviteLookup(token);

  if (lookup.isPending) {
    return <LoadingScreen />;
  }

  if (lookup.isError) {
    return (
      <CenteredPage
        title="Couldn't load this link"
        description="Check your connection and open the link again."
      />
    );
  }

  if (lookup.data.status !== "ready" || lookup.data.kind !== "link") {
    return (
      <CenteredPage
        title="This link is no longer active"
        description="Ask your team leader for a new invite."
      />
    );
  }

  if (user) {
    return <JoinAsSignedInUser token={token} link={lookup.data} user={user} />;
  }

  return <RequestInviteForm token={token} link={lookup.data} />;
}

export { JoinLinkPage };
