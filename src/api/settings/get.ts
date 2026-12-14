import { useQuery } from "@tanstack/react-query";
import { getUserSettingsFn } from "@/server/functions/settings";
import type { UserSettings } from "@/server/services/settings";

const settingsKeys = {
  all: ["settings"] as const,
  detail: (userId: string | undefined) => ["settings", userId] as const,
};

/** Loads the signed-in user's settings; the server returns the empty default when none were saved. */
function fetchUserSettings(): Promise<UserSettings> {
  return getUserSettingsFn();
}

/** Query for the signed-in user's settings, idle until the user is known. */
function useGetUserSettings(userId?: string) {
  return useQuery({
    queryKey: settingsKeys.detail(userId),
    enabled: Boolean(userId),
    queryFn: fetchUserSettings,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    retry: 2,
  });
}

export { fetchUserSettings, settingsKeys, useGetUserSettings };
