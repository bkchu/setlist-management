import { useEffect, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { MotionConfig } from "framer-motion";
import { toast } from "sonner";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useOnboardingRedirect } from "@/hooks/use-onboarding-redirect";
import { SettingsProvider } from "@/hooks/use-settings";
import { SongProvider } from "@/hooks/use-songs";
import appCss from "../index.css?url";

interface RouterContext {
  queryClient: QueryClient;
}

const SITE_URL = "https://setlist-manager.netlify.app";
const SITE_TITLE = "The Sunday Setlist — Worship Planning Made Simple";
const SITE_DESCRIPTION =
  "Plan, organize, and share your worship setlists with ease. The Sunday Setlist helps worship leaders build seamless services—song by song, key by key.";
const SOCIAL_IMAGE = `${SITE_URL}/og-image.png`;

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "The Sunday Setlist",
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "Productivity",
  operatingSystem: "Web",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
};

export const Route = createRootRouteWithContext<RouterContext>()({
  // src/start.ts turns server rendering off by default; the document shell still has to come from the server.
  ssr: true,
  head: () => ({
    meta: [
      { charSet: "UTF-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, user-scalable=0",
      },
      { title: SITE_TITLE },
      { name: "title", content: SITE_TITLE },
      { name: "description", content: SITE_DESCRIPTION },
      {
        name: "keywords",
        content:
          "worship setlist, church worship planning, setlist builder, worship leader tools, Sunday service planning, song management",
      },
      { name: "author", content: "The Sunday Setlist" },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE_URL}/` },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: SITE_DESCRIPTION },
      { property: "og:image", content: SOCIAL_IMAGE },
      { property: "og:site_name", content: "The Sunday Setlist" },
      { property: "og:locale", content: "en_US" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:url", content: `${SITE_URL}/` },
      { name: "twitter:title", content: SITE_TITLE },
      { name: "twitter:description", content: SITE_DESCRIPTION },
      { name: "twitter:image", content: SOCIAL_IMAGE },
      { name: "theme-color", content: "#0f172a" },
      { name: "msapplication-TileColor", content: "#0f172a" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      {
        rel: "icon",
        type: "image/png",
        sizes: "32x32",
        href: "/favicon-32x32.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "16x16",
        href: "/favicon-16x16.png",
      },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "canonical", href: `${SITE_URL}/` },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(STRUCTURED_DATA),
      },
    ],
  }),
  component: RootComponent,
});

function ToastOnJoin() {
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const toastNavigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(searchStr);
    const joined = params.get("joined");

    if (joined === "1") {
      const org = localStorage.getItem("joinSuccessOrgName");

      toast.success("Joined organization", {
        description: org ? `You are now a member of ${org}.` : "You're ready to collaborate.",
        action: {
          label: "Invite members",
          onClick: () => toastNavigate({ to: "/settings" }),
        },
      });
      localStorage.removeItem("joinSuccessOrgName");
    }
  }, [searchStr, toastNavigate]);

  return null;
}

function AuthGate() {
  const { isLoading } = useAuth();

  useOnboardingRedirect();

  if (isLoading) {
    return <LoadingScreen />;
  }

  return <Outlet />;
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="root">{children}</div>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <RootDocument>
      <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
        <MotionConfig reducedMotion="user">
          <QueryClientProvider client={queryClient}>
            <TooltipProvider delayDuration={300}>
              <AuthProvider>
                <SongProvider>
                  <SettingsProvider>
                    <ToastOnJoin />
                    <AuthGate />
                    <Toaster position="bottom-right" richColors />
                  </SettingsProvider>
                </SongProvider>
              </AuthProvider>
            </TooltipProvider>
            <ReactQueryDevtools initialIsOpen={false} />
          </QueryClientProvider>
        </MotionConfig>
      </ThemeProvider>
    </RootDocument>
  );
}
