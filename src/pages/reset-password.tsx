import { useEffect, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

export default function ResetPasswordPage() {
  const { updatePassword, isLoading } = useAuth();
  const navigate = useNavigate();
  // The emailed link lands here with ?token=... when it is still good and ?error=INVALID_TOKEN when it is not.
  const { token, error: linkError } = useSearch({ from: "/reset-password" });
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const resetToken = linkError ? undefined : token;

  useEffect(() => {
    if (!resetToken) {
      toast.error("Invalid link", {
        description: "The password reset link is invalid or expired.",
      });
      navigate({ to: "/login" });
    }
  }, [resetToken, navigate]);

  const handleSubmit = async (eventArgs: React.FormEvent) => {
    eventArgs.preventDefault();

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    if (!resetToken) {
      return;
    }

    setIsSubmitting(true);

    try {
      await updatePassword(password, resetToken);
      toast.success("Password updated", {
        description: "Sign in with your new password.",
      });
      navigate({ to: "/login" });
    } catch (error) {
      toast.error("Error updating password", {
        description:
          error instanceof Error ? error.message : "Could not update password.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-surface-base flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm flex flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <SundaySetlistLogo className="h-8 w-8 text-fg" />
          <div>
            <h1 className="text-headline text-fg">Reset password</h1>
            <p className="mt-1 text-body text-fg-muted">
              Enter a new password for your account.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">New password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(eventArgs) => setPassword(eventArgs.target.value)}
              required
              minLength={6}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(eventArgs) =>
                setConfirmPassword(eventArgs.target.value)
              }
              required
              minLength={6}
            />
          </div>

          <Button type="submit" disabled={isLoading || isSubmitting}>
            {isLoading || isSubmitting ? "Updating" : "Update password"}
          </Button>
        </form>
      </div>
    </div>
  );
}
