type Device = {
  userAgent: string;
  maxTouchPoints: number;
  isStandalone: boolean;
};

/**
 * Says whether this is Safari in a tab on an iPhone or iPad, the one place the Share then "Add to Home Screen" steps apply.
 * An iPad calls itself a Mac in its user agent, so touch points tell the two apart.
 */
function canOfferHomeScreen({
  userAgent,
  maxTouchPoints,
  isStandalone,
}: Device): boolean {
  const isApplePhoneOrTablet =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);

  return isApplePhoneOrTablet && !isOtherBrowser && !isStandalone;
}

export { canOfferHomeScreen };
