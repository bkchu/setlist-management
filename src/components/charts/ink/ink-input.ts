/** Says whether a touch came from a stylus, which Safari reports on the touch itself. */
function isStylusTouch(eventArgs: TouchEvent): boolean {
  const touch = eventArgs.touches[0] as (Touch & { touchType?: string }) | undefined;

  return touch?.touchType === "stylus";
}

export { isStylusTouch };
