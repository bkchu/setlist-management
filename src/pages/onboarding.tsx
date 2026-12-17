import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { CenteredPage } from "@/components/layout/centered-page";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";

/** Where a signed-in user with no organization creates one. Joining an existing team happens from an emailed invite, never from here. */
function OnboardingPage() {
  const { createOrganization, user, isLoading, orgsLoading } = useAuth();
  const navigate = useNavigate();
  const [organizationName, setOrganizationName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const hasOrganization = Boolean(user?.organizationId);

  useEffect(() => {
    if (hasOrganization) {
      void navigate({ to: "/", replace: true });
    }
  }, [hasOrganization, navigate]);

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setIsCreating(true);

    try {
      await createOrganization(organizationName);
      toast.success("Organization ready");
    } catch (error) {
      console.error("Failed to create organization:", error);
      toast.error("Couldn't create organization");
      setIsCreating(false);
    }
  };

  if (isLoading || orgsLoading || hasOrganization) {
    return <LoadingScreen />;
  }

  return (
    <CenteredPage
      title="Welcome to The Sunday Setlist"
      description="Name your team to start building setlists. You can invite everyone else afterwards."
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="organization-name">Organization name</Label>
          <Input
            id="organization-name"
            placeholder="Grace Community Church"
            required
            disabled={isCreating}
            value={organizationName}
            onChange={(changeEvent) => setOrganizationName(changeEvent.target.value)}
          />
        </div>
        <Button type="submit" disabled={isCreating} className="w-full">
          {isCreating ? "Creating" : "Create organization"}
        </Button>
        <p className="text-center text-label text-fg-dim">
          Joining a team that's already here? Ask your team leader for an invite. It comes by email
          and signs you in.
        </p>
      </form>
    </CenteredPage>
  );
}

export { OnboardingPage };
