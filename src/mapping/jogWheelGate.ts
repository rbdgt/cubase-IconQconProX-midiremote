/**
 * Central gates for the Jog Wheel.
 *
 * `isJogWheelSuppressed` gates the wheel's host commands (Jog / Nudge / Zoom): they are only
 * suppressed while the active encoder view is actually using the wheel for its own paging
 * (SCRUB-activated page scrolling on multi-page views, or the Plug-In page's Scrub bank paging).
 * Otherwise the wheel keeps its default Jog/Nudge/Zoom behaviour.
 *
 * `isScrubButtonOwnedByView` tells whether a SCRUB button press belongs to the active encoder view
 * (it toggles the view's wheel paging) instead of the global Scrub/Jog mode toggle.
 *
 * The raw `mJogLeftValue` / `mJogRightValue` outputs stay available for the views' own action
 * bindings / callbacks.
 */
type JogWheelPredicate = (context: MR_ActiveDevice) => boolean;

let suppressor: JogWheelPredicate | undefined;
let scrubButtonOwner: JogWheelPredicate | undefined;

export const setJogWheelSuppressor = (fn: JogWheelPredicate | undefined) => {
  suppressor = fn;
};

export const setScrubButtonOwner = (fn: JogWheelPredicate | undefined) => {
  scrubButtonOwner = fn;
};

const evaluatePredicate = (
  predicate: JogWheelPredicate | undefined,
  context: MR_ActiveDevice,
): boolean => {
  if (!predicate) {
    return false;
  }
  try {
    return Boolean(predicate(context));
  } catch (error) {
    return false;
  }
};

export const isJogWheelSuppressed = (context: MR_ActiveDevice): boolean =>
  evaluatePredicate(suppressor, context);

export const isScrubButtonOwnedByView = (context: MR_ActiveDevice): boolean =>
  evaluatePredicate(scrubButtonOwner, context);
