/**
 * @vendor Cline Examples
 * @device Knobby 4
 * @type simple
 * @example true
 */

import { bindQuickControls, bindTransport } from "/mapping/presets";
import { button, defineSurface, knob, range } from "/surfaces";

/**
 * A minimal reference surface: four knobs mapped to the selected track's Quick Controls 1-4, plus
 * Play and Stop buttons. Doubles as a build/export smoke test.
 */
export default defineSurface({
  meta: { vendor: "Cline Examples", device: "Knobby 4" },
  detection: { input: "Knobby 4", output: "Knobby 4", match: "contains" },

  surface(surface) {
    return {
      knobs: range(4, (index) =>
        knob(surface, {
          x: index * 3,
          y: 2,
          size: 2,
          midi: { kind: "cc", number: 20 + index, mode: "absolute" },
        }),
      ),
      buttons: {
        play: button(surface, { x: 0, y: 8, w: 2, h: 2, midi: { kind: "note", number: 40 } }),
        stop: button(surface, { x: 3, y: 8, w: 2, h: 2, midi: { kind: "note", number: 41 } }),
      },
    };
  },

  map({ page, elements }) {
    bindQuickControls(page, elements.knobs);
    bindTransport(page, { play: elements.buttons.play, stop: elements.buttons.stop });
  },
});
