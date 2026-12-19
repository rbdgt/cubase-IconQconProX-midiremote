/**
 * Central gate for the Jog Wheel's host commands (Jog / Nudge / Zoom). Encoder views that use the
 * wheel for their own purposes (the Plug-In page's parameter-bank paging and multi-page encoder
 * views' page scrolling) install a suppressor so the wheel never sends Jog/Nudge/Zoom commands
 * while they are active. The raw `mJogLeftValue` / `mJogRightValue` outputs stay available for
 * those views' own action bindings / callbacks.
 */
type JogWheelSuppressor = (context: MR_ActiveDevice) => boolean;

let suppressor: JogWheelSuppressor | undefined;

export const setJogWheelSuppressor = (fn: JogWheelSuppressor | undefined) => {
  suppressor = fn;
};

export const isJogWheelSuppressed = (context: MR_ActiveDevice): boolean => {
  if (!suppressor) {
    return false;
  }
  try {
    return Boolean(suppressor(context));
  } catch (error) {
    return false;
  }
};
