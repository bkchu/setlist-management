import { useState, useEffect } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SignInLinkRequest } from "@/components/auth/sign-in-link-request";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { EmailNotVerifiedError } from "@/lib/auth-errors";
import { getAuthProvidersFn } from "@/server/functions/auth-providers";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChromeIcon, GithubIcon } from "lucide-react";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

type Mode = "login" | "register" | "forgotPassword" | "signInLink";
type Notice = { title: string; description: string };

// Every auth action swaps this page for the loading screen and mounts it again, so a notice lives in the URL, not in state.
const NOTICES = new Map<string, Notice>([
  [
    "check-email",
    {
      title: "Check your email",
      description:
        "Please check your email to verify your account. Open the link we sent and you'll be signed in.",
    },
  ],
  [
    "verify-email",
    {
      title: "Verify your email to sign in",
      description: "Your email isn't verified yet. We sent you a new verification link.",
    },
  ],
]);

// A faint, static service order behind the identity statement. Decorative,
// reinforces "The Lectern" north star: the app is the setlist on the desk.
const SAMPLE_ORDER = [
  { title: "Praise", key: "G" },
  { title: "Goodness of God", key: "A" },
  { title: "King of Kings", key: "D" },
  { title: "Build My Life", key: "E" },
  { title: "Doxology", key: "C" },
  { title: "Communion", key: "—" },
  { title: "Sending", key: "G" },
];

export default function Login() {
  const {
    login,
    register,
    isLoading,
    signInWithProvider,
    sendPasswordResetEmail,
    user,
    orgsLoading,
  } = useAuth();
  const navigate = useNavigate();
  const { mode: qpMode, notice: noticeKey } = useSearch({ from: "/login" });
  const notice = noticeKey ? NOTICES.get(noticeKey) : undefined;

  const [mode, setMode] = useState<Mode>("login");
  const { data: providers } = useQuery({
    queryKey: ["authProviders"],
    queryFn: () => getAuthProvidersFn(),
    staleTime: Infinity,
  });
  const hasSocialSignIn = Boolean(providers?.google || providers?.github);

  useEffect(() => {
    setMode(
      qpMode === "register" || qpMode === "forgotPassword" || qpMode === "signInLink"
        ? qpMode
        : "login",
    );
  }, [qpMode]);

  useEffect(() => {
    // One try per tab, so a failed dev sign-in lands on the normal form and does not loop.
    if (
      import.meta.env.DEV &&
      import.meta.env.VITE_DEV_SIGN_IN === "1" &&
      !isLoading &&
      !user &&
      !window.sessionStorage.getItem("dev-sign-in-tried")
    ) {
      window.sessionStorage.setItem("dev-sign-in-tried", "1");
      window.location.replace("/api/auth/dev/sign-in");
    }
  }, [isLoading, user]);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });

  useEffect(() => {
    // Until the organizations have loaded, a user who has one looks like a user who has none.
    if (!isLoading && user && !orgsLoading) {
      if (user.organizationId) {
        navigate({ to: "/", replace: true });
      } else {
        navigate({ to: "/onboarding", replace: true });
      }
    }
  }, [user, isLoading, orgsLoading, navigate]);

  const handleChange = (eventArgs: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = eventArgs.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (eventArgs: React.FormEvent) => {
    eventArgs.preventDefault();

    try {
      if (mode === "login") {
        await login(formData.email, formData.password);
      } else if (mode === "register") {
        await register(formData.name, formData.email, formData.password);
        navigate({ to: "/login", search: { notice: "check-email" }, replace: true });
      } else if (mode === "forgotPassword") {
        await sendPasswordResetEmail(formData.email);
        toast.success("Reset link sent", {
          description: "Check your email to set a new password.",
        });
        setMode("login");
      }
    } catch (error) {
      if (error instanceof EmailNotVerifiedError) {
        navigate({ to: "/login", search: { notice: "verify-email" }, replace: true });

        return;
      }

      toast.error("Authentication error", {
        description:
          error instanceof Error ? error.message : "Failed to authenticate",
      });
    }
  };

  const isLoginMode = mode === "login";
  const isRegisterMode = mode === "register";
  const isForgotPasswordMode = mode === "forgotPassword";
  const isSignInLinkMode = mode === "signInLink";

  const title = isLoginMode
    ? "Sign in"
    : isRegisterMode
    ? "Create account"
    : isSignInLinkMode
    ? "Sign in with a link"
    : "Reset password";

  const description = isLoginMode
    ? "Welcome back."
    : isRegisterMode
    ? "Start managing your worship setlists."
    : isSignInLinkMode
    ? "We'll email you a link that signs you in. No password needed."
    : "We'll send a link to your email.";

  return (
    <div className="min-h-dvh bg-surface-base lg:grid lg:grid-cols-[5fr_6fr]">
      {/* Identity panel. Drenched warm-dark with a faint service order
          behind an editorial statement. Carries the brand voice; the form
          stays product-precise. */}
      <aside className="relative overflow-hidden bg-surface-sunken border-b lg:border-b-0 lg:border-r border-hairline">
        {/* Faint service-order texture */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 hidden lg:flex flex-col justify-center gap-3 px-12 opacity-[0.06]"
        >
          {SAMPLE_ORDER.map((entry, index) => (
            <div
              key={entry.title}
              className="flex items-baseline gap-4 font-mono text-display text-fg whitespace-nowrap"
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <span className="flex-1">{entry.title}</span>
              <span>{entry.key}</span>
            </div>
          ))}
        </div>

        {/* Brand statement */}
        <div className="relative flex h-full flex-col justify-between gap-10 px-6 py-10 sm:px-10 lg:px-12 lg:py-14">
          <div className="flex items-center gap-2">
            <SundaySetlistLogo size={28} className="shrink-0" />
            <span className="text-title text-fg">The Sunday Setlist</span>
          </div>

          <div className="max-w-md">
            <h2 className="text-display sm:text-[2rem] leading-[1.1] tracking-[-0.02em] text-fg">
              Every song, every key,
              <br />
              ready before Sunday.
            </h2>
            <p className="mt-4 text-body text-fg-muted max-w-sm">
              One place for the team to build the service, check their parts,
              and walk in prepared.
            </p>
          </div>

          <div className="hidden lg:block text-label text-fg-dim font-mono uppercase tracking-wide">
            For worship teams
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm flex flex-col gap-8">
          <div>
            <h1 className="text-headline text-fg">{title}</h1>
            <p className="mt-1 text-body text-fg-muted">{description}</p>
          </div>

          {notice ? (
            <Alert role="status">
              <AlertTitle>{notice.title}</AlertTitle>
              <AlertDescription>{notice.description}</AlertDescription>
            </Alert>
          ) : null}

          {isSignInLinkMode ? (
            <div className="flex flex-col gap-4">
              <SignInLinkRequest />
              <div className="text-center text-label text-fg-muted">
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="tap-target text-honey mouse:hover:underline"
                >
                  Back to sign in
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {isRegisterMode ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    name="name"
                    placeholder="John Doe"
                    required={isRegisterMode}
                    value={formData.name}
                    onChange={handleChange}
                  />
                </div>
              ) : null}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  required
                  value={formData.email}
                  onChange={handleChange}
                />
              </div>

              {isLoginMode || isRegisterMode ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {isLoginMode ? (
                      <button
                        type="button"
                        onClick={() => setMode("forgotPassword")}
                        className="tap-target text-label text-fg-muted hover:text-fg transition-colors duration-fast ease-out-quart touch:text-body"
                      >
                        Forgot password?
                      </button>
                    ) : null}
                  </div>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    required={isLoginMode || isRegisterMode}
                    minLength={6}
                    value={formData.password}
                    onChange={handleChange}
                  />
                  {isRegisterMode ? (
                    <p className="text-label text-fg-dim">
                      At least 6 characters
                    </p>
                  ) : null}
                </div>
              ) : null}

              <Button type="submit" disabled={isLoading} className="w-full">
                {isLoading
                  ? "Please wait"
                  : isLoginMode
                  ? "Sign in"
                  : isRegisterMode
                  ? "Create account"
                  : "Send reset link"}
              </Button>

              {isLoginMode ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setMode("signInLink")}
                >
                  Email me a sign-in link
                </Button>
              ) : null}

              {!isForgotPasswordMode && hasSocialSignIn ? (
                <>
                  <div className="flex items-center gap-3">
                    <span className="flex-1 h-px bg-hairline" />
                    <span className="text-label text-fg-dim uppercase tracking-wide">
                      Or
                    </span>
                    <span className="flex-1 h-px bg-hairline" />
                  </div>

                  <div
                    className={
                      providers?.google && providers.github
                        ? "grid grid-cols-2 gap-2"
                        : "grid gap-2"
                    }
                  >
                    {providers?.google ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => signInWithProvider("google")}
                        disabled={isLoading}
                      >
                        <ChromeIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Google
                      </Button>
                    ) : null}
                    {providers?.github ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => signInWithProvider("github")}
                        disabled={isLoading}
                      >
                        <GithubIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                        GitHub
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : null}

              <div className="text-center text-label text-fg-muted">
                {isLoginMode ? (
                  <>
                    Don't have an account?{" "}
                    <button
                      type="button"
                      onClick={() => setMode("register")}
                      className="tap-target text-honey hover:underline"
                    >
                      Sign up
                    </button>
                  </>
                ) : isRegisterMode ? (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => setMode("login")}
                      className="tap-target text-honey hover:underline"
                    >
                      Sign in
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className="text-honey hover:underline"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
