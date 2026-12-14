/**
 * @vendor Cline Examples
 * @device Fader 8
 * @type simple
 * @example true
 */

import { bindMixerVolumeStrip } from "/mapping/presets";
import { defineSurface, fader, range } from "/surfaces";

/**
 * A minimal reference surface: eight motorized faders mapped to the first eight MixConsole
 * channels (via pitch bend, one channel per fader). Doubles as a build/export smoke test.
 */
export default defineSurface({
  meta: { vendor: "Cline Examples", device: "Fader 8" },
  detection: { input: "Fader 8", output: "Fader 8", match: "contains" },

  surface(surface) {
    return {
      faders: range(8, (index) =>
        fader(surface, {
          x: index * 3,
          y: 10,
          w: 2,
          h: 12,
          midi: { kind: "pitchBend", channel: index },
        }),
      ),
    };
  },

  map({ page, elements }) {
    bindMixerVolumeStrip(page, elements.faders);
  },
});
