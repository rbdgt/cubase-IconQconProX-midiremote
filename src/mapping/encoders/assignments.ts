import { EncoderDisplayMode } from "/decorators/surface-elements/LedPushEncoder";
import type { McuSurfaceOptions, ParameterSlotsLayout } from "/engine/mcu/options";
import type { EncoderAssignmentConfig } from "./EncoderPage";

/** Empty encoder slot (no parameter, no push toggle). */
export const emptyEncoderAssignment = (): EncoderAssignmentConfig => ({
  displayMode: EncoderDisplayMode.SingleDot,
});

/**
 * Layout of a track-focused encoder page (the views where the page controls parameters of the
 * selected track, `areAssignmentsChannelRelated: false`):
 *
 *  - `"main"` (default): the page's 8 parameter slots live on the **main unit (X)** encoders
 *    (channel indices 8–15); the **extender (XS)** encoders get the fixed utility controls listed
 *    in `extender` (on/off, bypass, edit, …) or stay empty. This mirrors the Plug-In/Insert page.
 *  - `"all"`: the parameter slots are spread over **all 16 encoders** (extender 0–7 first, then main
 *    8–15) — the previous 16-slot behaviour. Changing this switch (per view via its
 *    `resolveParameterSlots` call / `options.parameterSlots`) is all that is needed to go back.
 */
export interface TrackPageLayout {
  /** Parameter slots in logical order: 8 entries for a single page, 16 for an `"all"` layout. */
  parameters: EncoderAssignmentConfig[] | ((slotIndex: number) => EncoderAssignmentConfig);
  /** Fixed utility assignments for the extender (XS) encoders (`"main"` layout only). */
  extender?: Array<EncoderAssignmentConfig | undefined>;
}

/** Resolves the layout for a page: surface option overrides the view's default. */
export function resolveParameterSlots(
  options: McuSurfaceOptions | undefined,
  viewDefault: ParameterSlotsLayout = "main",
): ParameterSlotsLayout {
  return options?.parameterSlots ?? viewDefault;
}

/**
 * Builds an `EncoderPageConfig.assignments` callback from a {@link TrackPageLayout}. The device
 * order comes from `options.devices` (extender/main halves), matching the Plug-In page logic.
 */
export function buildTrackPageAssignments(
  layout: TrackPageLayout,
  mode: ParameterSlotsLayout,
  options?: McuSurfaceOptions,
) {
  const deviceKinds = options?.devices ?? ["extender", "main"];
  const isExtenderChannel = (channelIndex: number) =>
    deviceKinds[Math.floor(channelIndex / 8)] === "extender";

  const getParameter = (slotIndex: number): EncoderAssignmentConfig => {
    if (typeof layout.parameters === "function") {
      return layout.parameters(slotIndex);
    }
    return layout.parameters[slotIndex] ?? emptyEncoderAssignment();
  };

  const getExtender = (slotIndex: number): EncoderAssignmentConfig =>
    layout.extender?.[slotIndex] ?? emptyEncoderAssignment();

  return (_channel: MR_MixerBankChannel, channelIndex: number): EncoderAssignmentConfig => {
    if (mode === "all") {
      return getParameter(channelIndex);
    }
    if (isExtenderChannel(channelIndex)) {
      return getExtender(channelIndex % 8);
    }
    return getParameter(channelIndex % 8);
  };
}

/** Splits a logical parameter list into 8-slot pages for the `"main"` layout. */
export function chunkEncoders<T>(items: T[], size = 8): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks.length > 0 ? chunks : [[]];
}
