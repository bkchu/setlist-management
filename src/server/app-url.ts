const LOCAL_PROTOCOL = "http";
const LOCAL_ENVIRONMENTS = ["development", "test"];

/**
 * Returns the origin that emailed links point at: BETTER_AUTH_URL when set, otherwise the origin of the request being served.
 * Only local development and tests may use the request fallback, because a forged Origin or Host header would otherwise choose where an emailed link goes.
 */
function getAppUrl(requestHeaders: Headers): string {
  const configured = process.env.BETTER_AUTH_URL;

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (!LOCAL_ENVIRONMENTS.includes(process.env.NODE_ENV ?? "")) {
    throw new Error(
      "BETTER_AUTH_URL is required to email links outside local development",
    );
  }

  const origin = requestHeaders.get("origin");

  if (origin) {
    return origin;
  }

  const protocol = requestHeaders.get("x-forwarded-proto") ?? LOCAL_PROTOCOL;

  return `${protocol}://${requestHeaders.get("host") ?? "localhost:3000"}`;
}

export { getAppUrl };
