import { BooleanContextVariable, ContextVariable, ObservableContextVariable } from "/util";

/**
 * Declares some global context-dependent variables that (may) affect multiple devices.
 *
 * `flipDisplayRowsByDefault` is the surface option of the same name (MCU surfaces pass it; simple
 * surfaces leave it off).
 */
export const createGlobalState = (flipDisplayRowsByDefault = false) => ({
  areMotorsActive: new BooleanContextVariable(),
  isValueDisplayModeActive: new BooleanContextVariable(),
  areDisplayRowsFlipped: new BooleanContextVariable(flipDisplayRowsByDefault),
  isFlipModeActive: new BooleanContextVariable(),
  isShiftModeActive: new BooleanContextVariable<[MR_ActiveMapping]>(),
  areChannelMetersEnabled: new BooleanContextVariable(),
  isGlobalLcdMeterModeVertical: new BooleanContextVariable(),
  shouldMeterOverloadsBeCleared: new BooleanContextVariable(true),
  selectedTrackName: new ObservableContextVariable(""),
  activeEncoderPageName: new ObservableContextVariable(""),
  /** Appended to the selected track name in the global LCD banner (e.g. " - Insert 3"). */
  activeEncoderPageBannerSuffix: new ObservableContextVariable(""),
  /** Optional right-aligned banner label on the main (X) unit's top screen (falls back to page name). */
  bannerRightTextMain: new ObservableContextVariable(""),
  /** Optional right-aligned banner label on the extender (XS) unit's top screen (falls back to page name). */
  bannerRightTextExtender: new ObservableContextVariable(""),
  /**
   * The currently active mapping (set on `page.mOnActivate`). Needed for DirectAccess calls and the
   * command availability report; DirectAccess itself must only be used from timer callbacks.
   */
  activeMapping: new ContextVariable<MR_ActiveMapping | undefined>(undefined),
  /** Plain fallback mirror of the active mapping (robust against context identity changes). */
  activeMappingPlain: undefined as MR_ActiveMapping | undefined,
  /** Returns the active mapping, falling back to the plain mirror. */
  getActiveMapping(context: MR_ActiveDevice): MR_ActiveMapping | undefined {
    return this.activeMapping.get(context) ?? this.activeMappingPlain;
  },
});

export type GlobalState = ReturnType<typeof createGlobalState>;
