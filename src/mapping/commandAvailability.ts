/**
 * Command-binding registry and availability diagnostics (API 1.3 `MR_CommandBinding.canPerform`).
 *
 * Command bindings cannot be skipped while the script builds its mapping: `canPerform` requires an
 * active mapping, which only exists once the mapping has been activated by the host. This helper
 * therefore tracks all command bindings created by the MCU mapping and reports (on mapping
 * activation) which of them are currently performable. Unavailable commands are already ignored by
 * Cubase when their button is pressed — the report is a diagnostic guard, not a functional switch.
 */

interface TrackedCommandBinding {
  label: string;
  binding: MR_CommandBinding;
}

const trackedCommandBindings: TrackedCommandBinding[] = [];

/** Creates a command binding and registers it for the availability report. */
export function makeTrackedCommandBinding(
  page: MR_FactoryMappingPage,
  surfaceValue: MR_SurfaceValue,
  commandCategory: string,
  commandName: string,
  label?: string,
): MR_CommandBinding {
  const binding = page.makeCommandBinding(surfaceValue, commandCategory, commandName);
  trackedCommandBindings.push({
    label: label ?? commandCategory + " / " + commandName,
    binding,
  });
  return binding;
}

/**
 * Logs a summary of the tracked command bindings' availability to the Script Console. Call from a
 * callback that receives the active mapping (e.g. `page.mOnActivate`).
 */
export function logCommandAvailability(mapping: MR_ActiveMapping): void {
  const unavailable: string[] = [];
  for (const entry of trackedCommandBindings) {
    let canPerform = true;
    try {
      if (typeof entry.binding.canPerform === "function") {
        canPerform = entry.binding.canPerform(mapping);
      }
    } catch (error) {
      // Treat errors (e.g. host API not available) as performable; this is only a diagnostic.
      canPerform = true;
    }
    if (!canPerform) {
      unavailable.push(entry.label);
    }
  }
  console.log(
    "[commands] " +
      (trackedCommandBindings.length - unavailable.length) +
      "/" +
      trackedCommandBindings.length +
      " command bindings performable" +
      (unavailable.length > 0 ? "; unavailable: " + unavailable.join(", ") : ""),
  );
}
