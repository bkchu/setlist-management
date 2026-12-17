import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SignInLinkRequest } from "@/components/auth/sign-in-link-request";
import { CenteredPage } from "@/components/layout/centered-page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

type SignInStep = "ready" | "signing-in" | "expired";

/**
 * The page an emailed sign-in link opens.
 * Signing in takes a tap, because mail scanners open every link in an email and a link that signed in on load would be spent before its owner saw it.
 */
function SignInLinkPage({ token }: { token?: string }) {
  const { signInWithLink } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<SignInStep>(token ? "ready" : "expired");

  const handleSignIn = async () => {
    setStep("signing-in");

    const isSignedIn = token ? await signInWithLink(token).catch(() => false) : false;

    if (isSignedIn) {
      await navigate({ to: "/", replace: true });
    } else {
      setStep("expired");
    }
  };

  if (step === "expired") {
    return (
      <CenteredPage
        title="This sign-in link has expired"
        description="A link works once and lasts 15 minutes. Enter your email and we'll send a new one."
      >
        <SignInLinkRequest />
      </CenteredPage>
    );
  }

  return (
    <CenteredPage title="Sign in" description="One tap and you're in The Sunday Setlist.">
      <Button onClick={handleSignIn} disabled={step === "signing-in"} className="w-full">
        {step === "signing-in" ? "Signing in" : "Sign in"}
      </Button>
    </CenteredPage>
  );
}

export { SignInLinkPage };
