import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateUserSettingsFn } from "@/server/functions/settings";
import type { UserSettings } from "@/server/services/settings";
import { settingsKeys } from "./get";

interface UpdateSettingsPayload {
  userId: string;
  oneTouchSongs: { songIds: string[] };
}

/** Saves the signed-in user's settings; the server takes the user from the session, not from the payload. */
function upsertUserSettings({ oneTouchSongs }: UpdateSettingsPayload): Promise<UserSettings> {
  return updateUserSettingsFn({ data: { oneTouchSongs } });
}

/** Mutation that saves the user's settings and refreshes the cached copy. */
function useUpdateUserSettings(userId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { oneTouchSongs: { songIds: string[] } }) =>
      upsertUserSettings({ userId, oneTouchSongs: payload.oneTouchSongs }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.detail(userId) });
    },
  });
}

export { upsertUserSettings, useUpdateUserSettings };
export type { UpdateSettingsPayload };
