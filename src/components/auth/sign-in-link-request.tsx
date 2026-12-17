import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { getErrorMessage } from "@/lib/error-message";

type RequestState =
  { step: "idle" } | { step: "sending" } | { step: "sent" } | { step: "failed"; message: string };

/** Asks for an email address and sends it a link that signs in without a password; it says the same thing whether or not the address has an account. */
function SignInLinkRequest() {
  const { sendSignInLink } = useAuth();
  const [email, setEmail] = useState("");
  const [request, setRequest] = useState<RequestState>({ step: "idle" });

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setRequest({ step: "sending" });

    try {
      await sendSignInLink(email.trim());
      setRequest({ step: "sent" });
    } catch (error) {
      setRequest({
        step: "failed",
        message: getErrorMessage(error, "Couldn't send the sign-in link"),
      });
    }
  };

  if (request.step === "sent") {
    return (
      <div role="status" className="rounded-md border border-hairline px-4 py-3">
        <p className="text-title text-fg">Check your email</p>
        <p className="mt-1 text-body text-fg-muted">
          If {email.trim()} has an account, we sent it a link that signs you in. It works for 15
          minutes.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sign-in-link-email">Email</Label>
        <Input
          id="sign-in-link-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          value={email}
          onChange={(changeEvent) => setEmail(changeEvent.target.value)}
        />
        {request.step === "failed" ? (
          <p role="alert" className="text-label text-coral">
            {request.message}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={request.step === "sending"} className="w-full">
        {request.step === "sending" ? "Sending" : "Email me a sign-in link"}
      </Button>
    </form>
  );
}

export { SignInLinkRequest };
