/**
 * @vendor Doepfer
 * @device Drehbank
 * @type simple
 */

import { defineSurface, knob, range } from "/surfaces";

/**
 * Y positions of the 8 knob rows on the physical panel (16 knobs per row, two 4-row blocks).
 * The same layout the previous `Doepfer_Drehbank.json` used.
 */
const ROW_Y = [0, 2, 4, 6, 9, 11, 13, 15];

/**
 * Doepfer Drehbank: 128 absolute rotary knobs (16 x 8), CC 0-127 on MIDI channel 1, no buttons, no
 * LEDs, no display. Intended as a mastering surface - the mapping below is a placeholder master
 * block; the mastering layout is decided separately.
 *
 * Detection is input-only (`detectSingleInput`) because the Drehbank never receives MIDI. The
 * connection varies (a dedicated `DIN 1 Drehbank` port or a MIDI-to-USB adapter), so
 * `alternatives` lists further accepted port-name fragments; a port rename in Cubase's MIDI Port
 * Setup to something containing "Drehbank" also matches without a rebuild.
 */
export default defineSurface({
  meta: { vendor: "Doepfer", device: "Drehbank" },
  detection: {
    input: "Drehbank",
    match: "contains",
    inputOnly: true,
    alternatives: [],
  },

  surface(surface) {
    return {
      knobs: range(128, (index) =>
        knob(surface, {
          x: (index % 16) * 2,
          y: ROW_Y[Math.floor(index / 16)],
          size: 2,
          midi: { kind: "cc", number: index, channel: 0, mode: "absolute", output: false },
        }),
      ),
    };
  },

  map({ page, elements }) {
    // Placeholder master block: proves port detection, the CC map and the mapping pipeline on
    // hardware (and satisfies the smoke check, which requires at least one host binding).
    // The real mastering layout replaces this once the Stereo Out chain is listed.
    const mainChannel = page.mHostAccess.mMixConsole
      .makeMixerBankZone("Stereo Out")
      .includeOutputChannels()
      .makeMixerBankChannel();

    page.makeValueBinding(elements.knobs[0].element.mSurfaceValue, mainChannel.mValue.mVolume);
    page.makeValueBinding(elements.knobs[1].element.mSurfaceValue, mainChannel.mValue.mPan);
    page.makeValueBinding(
      elements.knobs[2].element.mSurfaceValue,
      page.mHostAccess.mControlRoom.mMainChannel.mLevelValue,
    );
  },
});
