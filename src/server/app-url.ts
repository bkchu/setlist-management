const LOCAL_PROTOCOL = "http";

/**
 * Returns the origin that emailed links point at: BETTER_AUTH_URL when set, otherwise the origin of the request being served.
 * Production refuses the request fallback, because a forged Host header would then choose where an emailed link goes.
 */
function getAppUrl(requestHeaders: Headers): string {
  const configured = process.env.BETTER_AUTH_URL;

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_URL is required to email links in production");
  }

  const origin = requestHeaders.get("origin");

  if (origin) {
    return origin;
  }

  const protocol = requestHeaders.get("x-forwarded-proto") ?? LOCAL_PROTOCOL;

  return `${protocol}://${requestHeaders.get("host") ?? "localhost:3000"}`;
}

export { getAppUrl };
