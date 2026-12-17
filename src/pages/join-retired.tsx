import { Link } from "@tanstack/react-router";
import { CenteredPage } from "@/components/layout/centered-page";
import { Button } from "@/components/ui/button";

/** What a link from the retired invite-code flow shows now that teams invite by email. */
function JoinRetiredPage() {
  return (
    <CenteredPage
      title="Invite codes have been replaced"
      description="Ask your team leader to invite you by email. The email has one link that signs you in and adds you to the team."
    >
      <Button asChild variant="outline" className="w-full">
        <Link to="/login">Go to sign in</Link>
      </Button>
    </CenteredPage>
  );
}

export { JoinRetiredPage };
