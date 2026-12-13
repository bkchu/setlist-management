import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import { AuthError } from "@supabase/supabase-js";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

function isSupabaseAuthError(
  error: unknown
): error is AuthError & { code?: string } {
  return error instanceof AuthError;
}

export default function ResetPasswordPage() {
  const { user, updatePassword, isLoading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isLoading || isSubmitting) {
      return;
    }

    if (!user) {
      toast.error("Invalid link", {
        description: "The password reset link is invalid or expired.",
      });
      navigate({ to: "/login" });
    }
  }, [user, navigate, isLoading, isSubmitting]);

  const handleSubmit = async (eventArgs: React.FormEvent) => {
    eventArgs.preventDefault();

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setIsSubmitting(true);

    try {
      await updatePassword(password);
      toast.success("Password updated", {
        description: "Sign in with your new password.",
      });
      navigate({ to: "/login" });
    } catch (error) {
      let description = "Could not update password.";

      if (isSupabaseAuthError(error) && error.code === "same_password") {
        description =
          "Your new password must be different from your old password.";
      } else if (error instanceof Error) {
        description = error.message;
      }

      toast.error("Error updating password", {
        description,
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
