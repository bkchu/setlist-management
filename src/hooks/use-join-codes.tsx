import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import {
  createJoinCodeFn,
  listJoinCodesFn,
  redeemJoinCodeFn,
  revokeJoinCodeFn,
  validateJoinCodeFn,
} from "@/server/functions/join-codes";
import type {
  JoinCode,
  JoinCodeRedemption,
  JoinCodeValidation,
} from "@/server/services/join-codes";

interface CreateJoinCodeData {
  organizationId: string;
  expiresInHours?: number;
}

interface UseJoinCodesResult {
  joinCodes: JoinCode[];
  isLoading: boolean;
  error: string | null;
  generateJoinCode: (data: CreateJoinCodeData) => Promise<JoinCode>;
  revokeJoinCode: (codeId: string) => Promise<void>;
  validateJoinCode: (code: string) => Promise<JoinCodeValidation>;
  useJoinCode: (code: string) => Promise<JoinCodeRedemption>;
  refreshJoinCodes: () => Promise<void>;
}

const joinCodeKeys = {
  list: (organizationId: string | undefined) => ["joinCodes", organizationId] as const,
};

/**
 * Lists the active organization's invite codes and exposes the invite actions.
 * Creating and revoking are owner-only on the server, and redeeming a code for an organization the user already belongs to succeeds without spending the code.
 */
function useJoinCodes(): UseJoinCodesResult {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const organizationId = user?.organizationId;

  const listQuery = useQuery({
    queryKey: joinCodeKeys.list(organizationId),
    queryFn: () => listJoinCodesFn({ data: { organizationId: organizationId as string } }),
    enabled: Boolean(organizationId),
    // Another member redeeming a code changes this list, so a cached copy is never trusted on mount.
    refetchOnMount: "always",
  });
  const refetchJoinCodes = listQuery.refetch;

  const createMutation = useMutation({
    mutationFn: (data: CreateJoinCodeData) => createJoinCodeFn({ data }),
    onSuccess: (created) => {
      queryClient.setQueryData<JoinCode[]>(
        joinCodeKeys.list(created.organizationId),
        (current = []) => [created, ...current],
      );
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (joinCodeId: string) => revokeJoinCodeFn({ data: { joinCodeId } }),
    onSuccess: (_result, joinCodeId) => {
      queryClient.setQueryData<JoinCode[]>(joinCodeKeys.list(organizationId), (current = []) =>
        current.filter((joinCode) => joinCode.id !== joinCodeId),
      );
      toast.success("Invite link revoked successfully");
    },
  });

  const validateJoinCode = useCallback(async (code: string): Promise<JoinCodeValidation> => {
    try {
      return await validateJoinCodeFn({ data: { code } });
    } catch (error) {
      console.error("Error validating invite code:", error);

      return { isValid: false };
    }
  }, []);

  const redeemJoinCode = useCallback(async (code: string): Promise<JoinCodeRedemption> => {
    const redemption = await redeemJoinCodeFn({ data: { code } });

    toast.success(
      redemption.alreadyMember
        ? `You're already a member of ${redemption.organizationName}`
        : `Successfully joined ${redemption.organizationName}!`,
    );

    return redemption;
  }, []);

  const refreshJoinCodes = useCallback(async (): Promise<void> => {
    await refetchJoinCodes();
  }, [refetchJoinCodes]);

  const failure = listQuery.error ?? createMutation.error ?? revokeMutation.error;

  return {
    joinCodes: listQuery.data ?? [],
    isLoading: listQuery.isFetching || createMutation.isPending || revokeMutation.isPending,
    error: failure ? failure.message : null,
    generateJoinCode: createMutation.mutateAsync,
    revokeJoinCode: revokeMutation.mutateAsync,
    validateJoinCode,
    useJoinCode: redeemJoinCode,
    refreshJoinCodes,
  };
}

/** Builds the invite link a teammate opens to join with a code. */
function getJoinUrl(code: string): string {
  return `${window.location.origin}/join?code=${code}`;
}

export { getJoinUrl, useJoinCodes };
export type { CreateJoinCodeData, JoinCode, UseJoinCodesResult };
