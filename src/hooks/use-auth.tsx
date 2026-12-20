import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { organizationKeys } from "@/api/organizations/keys";
import { authClient } from "@/lib/auth-client";
import { EmailNotVerifiedError } from "@/lib/auth-errors";
import { onUnauthorized } from "@/lib/unauthorized";
import { createOrganizationFn, listOrganizationsFn } from "@/server/functions/organizations";
import type { OrganizationSummary } from "@/server/services/organizations";
import type { OrganizationMembership, User } from "@/types";

interface AuthContextProps {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Creates the account and emails a verification link; the user is not signed in until they open it. */
  register: (name: string, email: string, password: string) => Promise<void>;
  /** Leaves for the provider's sign-in page and comes back to `returnPath`, the app's home by default. */
  signInWithProvider: (provider: "google" | "github", returnPath?: string) => Promise<void>;
  /** Emails a link that signs the address in; resolves the same way whether or not it has an account. */
  sendSignInLink: (email: string) => Promise<void>;
  /** Signs in with the token from an emailed sign-in link; resolves false when the link is spent or expired. */
  signInWithLink: (token: string) => Promise<boolean>;
  /** Makes an organization the user just joined the active one, signing in as `userId` first when the join started a new session. */
  showOrganization: (joined: { userId: string; organizationId: string }) => Promise<void>;
  sendPasswordResetEmail: (email: string) => Promise<void>;
  updatePassword: (password: string, token: string) => Promise<void>;
  switchOrganization: (organizationId: string) => void;
  createOrganization: (name: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  orgsLoading: boolean;
}

type AuthClientResult = { error: { message?: string; code?: string } | null };

// Better Auth answers a sign-in with this code (and a 403) while the email is unverified.
const EMAIL_NOT_VERIFIED_CODE = "EMAIL_NOT_VERIFIED";
// The auth client refetches the session 10 ms after these calls, which would cancel the refetch awaited here.
const WITHOUT_SESSION_SIGNAL = { disableSignal: true };

const AuthContext = createContext<AuthContextProps | undefined>(undefined);

/** Rejects when an auth client call failed; the client reports failures in its result instead of throwing. */
async function settle(call: Promise<AuthClientResult>, fallbackMessage: string): Promise<void> {
  const { error } = await call;

  if (error?.code === EMAIL_NOT_VERIFIED_CODE) {
    throw new EmailNotVerifiedError();
  }

  if (error) {
    throw new Error(error.message || fallbackMessage);
  }
}

function toMembership(organization: OrganizationSummary): OrganizationMembership {
  return {
    id: organization.id,
    organizationId: organization.id,
    organizationName: organization.name,
    role: organization.role,
    createdAt: organization.createdAt,
  };
}

/** Holds the signed-in user, their organizations and the active one, and exposes the auth actions. */
function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const session = authClient.useSession();
  const refetchSession = session.refetch;
  const userId = session.data?.user.id;
  const userEmail = session.data?.user.email;
  const userName = session.data?.user.name;
  const [selection, setSelection] = useState<{ userId: string; organizationId: string }>();
  const [pendingActions, setPendingActions] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const previousUserIdRef = useRef<string | undefined>(undefined);

  // Declared above the organizations query so the new user's query is built after the cache is emptied, not removed with it.
  useEffect(() => {
    const previousUserId = previousUserIdRef.current;

    previousUserIdRef.current = userId;

    if (previousUserId && previousUserId !== userId) {
      queryClient.clear();
    }
  }, [userId, queryClient]);

  const organizationsQuery = useQuery({
    queryKey: organizationKeys.list(userId),
    queryFn: () => listOrganizationsFn(),
    enabled: Boolean(userId),
  });
  const refetchOrganizations = organizationsQuery.refetch;

  const user = useMemo<User | null>(() => {
    if (!userId || !userEmail) {
      return null;
    }

    const organizations = (organizationsQuery.data ?? []).map(toMembership);
    const selectedId = selection?.userId === userId ? selection.organizationId : undefined;
    const isSelectionValid = organizations.some(
      (organization) => organization.organizationId === selectedId,
    );

    return {
      id: userId,
      email: userEmail,
      name: userName || userEmail.split("@")[0],
      organizationId: isSelectionValid ? selectedId : organizations[0]?.organizationId,
      organizations,
    };
  }, [userId, userEmail, userName, organizationsQuery.data, selection]);

  useEffect(
    () =>
      onUnauthorized(() => {
        void authClient
          .signOut({ fetchOptions: WITHOUT_SESSION_SIGNAL })
          .catch(() => undefined)
          .then(() => refetchSession())
          .then(() => queryClient.clear());
      }),
    [queryClient, refetchSession],
  );

  const runAction = useCallback(async <Result,>(action: () => Promise<Result>): Promise<Result> => {
    setPendingActions((count) => count + 1);
    setError(null);

    try {
      return await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong");

      throw caught;
    } finally {
      setPendingActions((count) => count - 1);
    }
  }, []);

  const login = useCallback(
    (email: string, password: string) =>
      runAction(async () => {
        await settle(
          authClient.signIn.email({ email, password, fetchOptions: WITHOUT_SESSION_SIGNAL }),
          "Failed to sign in",
        );
        await refetchSession();
      }),
    [runAction, refetchSession],
  );

  const register = useCallback(
    (name: string, email: string, password: string) =>
      runAction(() =>
        settle(
          authClient.signUp.email({
            name,
            email,
            password,
            callbackURL: "/",
            // Sign-up starts no session (the email has to be verified first), so there is nothing to refetch.
            fetchOptions: WITHOUT_SESSION_SIGNAL,
          }),
          "Failed to create account",
        ),
      ),
    [runAction],
  );

  const logout = useCallback(
    () =>
      runAction(async () => {
        await settle(
          authClient.signOut({ fetchOptions: WITHOUT_SESSION_SIGNAL }),
          "Failed to sign out",
        );
        await refetchSession();
        queryClient.clear();
      }),
    [runAction, refetchSession, queryClient],
  );

  const signInWithProvider = useCallback(
    (provider: "google" | "github", returnPath = "") =>
      runAction(() =>
        settle(
          authClient.signIn.social({
            provider,
            callbackURL: `${window.location.origin}${returnPath}`,
          }),
          `Failed to sign in with ${provider}`,
        ),
      ),
    [runAction],
  );

  /** Resolves once the session and that user's organizations are both loaded, so the page shown next has them on its first render. */
  const loadSignedInUser = useCallback(
    async (signedInUserId: string) => {
      await refetchSession();
      await queryClient.fetchQuery({
        queryKey: organizationKeys.list(signedInUserId),
        queryFn: () => listOrganizationsFn(),
        staleTime: 0,
      });
    },
    [refetchSession, queryClient],
  );

  const sendSignInLink = useCallback(
    (email: string) =>
      settle(
        authClient.signIn.magicLink({ email, fetchOptions: WITHOUT_SESSION_SIGNAL }),
        "Couldn't send the sign-in link",
      ),
    [],
  );

  const signInWithLink = useCallback(
    async (token: string): Promise<boolean> => {
      const { data } = await authClient.magicLink.verify({
        query: { token },
        fetchOptions: WITHOUT_SESSION_SIGNAL,
      });

      // A spent or expired link answers with a redirect to the app's own HTML, so only a body that carries a user is a sign-in.
      if (!data || typeof data !== "object" || !("user" in data)) {
        return false;
      }

      await loadSignedInUser(data.user.id);

      return true;
    },
    [loadSignedInUser],
  );

  const showOrganization = useCallback(
    async (joined: { userId: string; organizationId: string }) => {
      setSelection(joined);
      await loadSignedInUser(joined.userId);
    },
    [loadSignedInUser],
  );

  const sendPasswordResetEmail = useCallback(
    (email: string) =>
      runAction(() =>
        settle(
          authClient.requestPasswordReset({
            email,
            redirectTo: `${window.location.origin}/reset-password`,
          }),
          "Failed to send reset email",
        ),
      ),
    [runAction],
  );

  const updatePassword = useCallback(
    (password: string, token: string) =>
      runAction(() =>
        settle(
          authClient.resetPassword({ newPassword: password, token }),
          "Failed to update password",
        ),
      ),
    [runAction],
  );

  const switchOrganization = useCallback(
    (organizationId: string) => {
      if (userId) {
        setSelection({ userId, organizationId });
      }
    },
    [userId],
  );

  const createOrganization = useCallback(
    (name: string) =>
      runAction(async () => {
        if (!userId) {
          throw new Error("User not authenticated");
        }

        const created = await createOrganizationFn({ data: { name } });

        queryClient.setQueryData<OrganizationSummary[]>(
          organizationKeys.list(userId),
          (current = []) => [...current, created],
        );
        setSelection({ userId, organizationId: created.id });
      }),
    [runAction, queryClient, userId],
  );

  const refreshUser = useCallback(async () => {
    await refetchSession();

    if (userId) {
      await refetchOrganizations();
    }

    setSelection(undefined);
  }, [refetchSession, refetchOrganizations, userId]);

  const contextValue = useMemo<AuthContextProps>(
    () => ({
      user,
      login,
      logout,
      register,
      signInWithProvider,
      sendSignInLink,
      signInWithLink,
      showOrganization,
      sendPasswordResetEmail,
      updatePassword,
      switchOrganization,
      createOrganization,
      refreshUser,
      isLoading: session.isPending || pendingActions > 0,
      error,
      orgsLoading: organizationsQuery.isLoading,
    }),
    [
      user,
      login,
      logout,
      register,
      signInWithProvider,
      sendSignInLink,
      signInWithLink,
      showOrganization,
      sendPasswordResetEmail,
      updatePassword,
      switchOrganization,
      createOrganization,
      refreshUser,
      session.isPending,
      pendingActions,
      error,
      organizationsQuery.isLoading,
    ],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

/** Reads the auth context; throws outside an `AuthProvider`. */
function useAuth(): AuthContextProps {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}

export { AuthProvider, useAuth };
