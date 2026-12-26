/** Query options that check for newer data when someone comes back to a screen, wakes the device or gets back online. */
const refreshOnReturn = {
  staleTime: 30 * 1000,
  refetchOnMount: true,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
} as const;

export { refreshOnReturn };
