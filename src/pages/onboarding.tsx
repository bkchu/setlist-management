import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Building2Icon, UsersIcon, Loader2Icon } from "lucide-react";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

type OnboardingChoice = "create" | "join" | null;

export default function Onboarding() {
  const { createOrganization, user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { code } = useSearch({ from: "/onboarding" });
  const [choice, setChoice] = useState<OnboardingChoice>(null);
  const [organizationName, setOrganizationName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  if (user?.organizationId) {
    navigate({ to: "/" });
    return null;
  }

  const handleCreateOrganization = async (eventArgs: React.FormEvent) => {
    eventArgs.preventDefault();

    if (!organizationName.trim()) {
      toast.error("Organization name is required");
      return;
    }

    setIsCreating(true);

    try {
      await createOrganization(organizationName);
      toast.success("Organization ready");
      navigate({ to: "/" });
    } catch (error) {
      console.error("Failed to create organization:", error);
      toast.error("Couldn't create organization");
    } finally {
      setIsCreating(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-surface-base text-fg-muted text-body">
        <span className="inline-flex items-center gap-2">
          <Loader2Icon
            className="h-3.5 w-3.5 animate-spin"
            strokeWidth={1.75}
          />
          Loading
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-surface-base flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg flex flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <SundaySetlistLogo className="h-8 w-8 text-fg" />
          <div>
            <h1 className="text-headline text-fg">Welcome to The Sunday Setlist</h1>
            <p className="mt-1 text-body text-fg-muted">
              Set up your team to start managing setlists.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="text-label text-fg-dim uppercase tracking-wide">
            How would you like to start?
          </div>

          <RadioGroup
            value={choice || ""}
            onValueChange={(value) => setChoice(value as OnboardingChoice)}
            className="gap-2"
          >
            <Label
              htmlFor="create"
              className="flex items-start gap-3 rounded-md border border-hairline px-4 py-3 cursor-pointer hover:bg-surface-elevated transition-colors duration-fast ease-out-quart data-[state=on]:bg-surface-elevated"
            >
              <RadioGroupItem value="create" id="create" className="mt-0.5" />
              <div className="flex-1">
                <div className="inline-flex items-center gap-2 text-title text-fg">
                  <Building2Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Create a new organization
                </div>
                <p className="mt-1 text-label text-fg-muted">
                  Start with your own org, invite team members later.
                </p>
              </div>
            </Label>

            <Label
              htmlFor="join"
              className="flex items-start gap-3 rounded-md border border-hairline px-4 py-3 cursor-pointer hover:bg-surface-elevated transition-colors duration-fast ease-out-quart"
            >
              <RadioGroupItem value="join" id="join" className="mt-0.5" />
              <div className="flex-1">
                <div className="inline-flex items-center gap-2 text-title text-fg">
                  <UsersIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Join an existing organization
                </div>
                <p className="mt-1 text-label text-fg-muted">
                  Use an invite link from an organization owner.
                </p>
              </div>
            </Label>
          </RadioGroup>

          {choice === "create" ? (
            <form
              onSubmit={handleCreateOrganization}
              className="flex flex-col gap-3 pt-4 border-t border-hairline"
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="orgName">Organization name</Label>
                <Input
                  id="orgName"
                  value={organizationName}
                  onChange={(eventArgs) =>
                    setOrganizationName(eventArgs.target.value)
                  }
                  placeholder="e.g. Grace Community Church"
                  required
                  disabled={isCreating}
                />
              </div>
              <Button type="submit" disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Loader2Icon
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.75}
                    />
                    Creating
                  </>
                ) : (
                  "Create organization"
                )}
              </Button>
            </form>
          ) : null}

          {choice === "join" ? (
            <div className="pt-4 border-t border-hairline flex flex-col gap-3">
              <p className="text-body text-fg-muted">
                Ask an org owner to send their invite link. You'll land here
                when you click it.
              </p>
              <p className="text-label text-fg-dim font-mono">
                setlist-manager.netlify.app/join?code=ABC123
              </p>
              <div>
                <Button
                  variant="outline"
                  onClick={() =>
                    navigate({
                      to: "/join",
                      search: { code: code || undefined },
                    })
                  }
                >
                  I already have a code
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
