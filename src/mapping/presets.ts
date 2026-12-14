import { AuthoredElement } from "/surfaces/types";

/**
 * Reusable mappings from authored surface controls to Cubase host functions. These cover the
 * common "few knobs/sliders/buttons" cases. For anything custom, use `page.makeValueBinding` /
 * `page.makeCommandBinding` directly inside a surface's `map()` callback.
 */

type Page = MR_FactoryMappingPage;

function surfaceValue(element: AuthoredElement): MR_SurfaceValue {
  return (element.element as any).mSurfaceValue as MR_SurfaceValue;
}

/** Maps encoders/knobs to the selected track's Quick Controls, starting at `startIndex`. */
export function bindQuickControls(page: Page, knobs: AuthoredElement[], startIndex = 0) {
  const quickControls = page.mHostAccess.mTrackSelection.mMixerChannel.mQuickControls;
  knobs.forEach((knob, index) => {
    page.makeValueBinding(surfaceValue(knob), quickControls.getByIndex(startIndex + index));
  });
}

/** Maps a control to the selected track's volume. */
export function bindSelectedTrackVolume(page: Page, element: AuthoredElement) {
  page.makeValueBinding(
    surfaceValue(element),
    page.mHostAccess.mTrackSelection.mMixerChannel.mValue.mVolume,
  );
}

/** Maps a control to the selected track's pan. */
export function bindSelectedTrackPan(page: Page, element: AuthoredElement) {
  page.makeValueBinding(
    surfaceValue(element),
    page.mHostAccess.mTrackSelection.mMixerChannel.mValue.mPan,
  );
}

/** Maps a button to the selected track's mute state. */
export function bindSelectedTrackMute(page: Page, element: AuthoredElement) {
  page
    .makeValueBinding(
      surfaceValue(element),
      page.mHostAccess.mTrackSelection.mMixerChannel.mValue.mMute,
    )
    .setTypeToggle();
}

/** Maps a button to the selected track's solo state. */
export function bindSelectedTrackSolo(page: Page, element: AuthoredElement) {
  page
    .makeValueBinding(
      surfaceValue(element),
      page.mHostAccess.mTrackSelection.mMixerChannel.mValue.mSolo,
    )
    .setTypeToggle();
}

/**
 * Maps an array of faders to consecutive MixConsole channels. Creates a dedicated mixer bank zone
 * (the first fader controls the first channel of the bank, and so on). Returns the bank zone so
 * callers can add bank navigation.
 */
export function bindMixerVolumeStrip(
  page: Page,
  faders: AuthoredElement[],
  startChannel = 0,
): MR_MixerBankZone {
  const bankZone = page.mHostAccess.mMixConsole.makeMixerBankZone();
  // Advance the bank cursor so the first fader controls `startChannel`.
  for (let index = 0; index < startChannel; index++) {
    bankZone.makeMixerBankChannel();
  }
  faders.forEach((fader) => {
    const channel = bankZone.makeMixerBankChannel();
    page.makeValueBinding(surfaceValue(fader), channel.mValue.mVolume);
  });
  return bankZone;
}

/** Maps buttons to transport functions. */
export function bindTransport(
  page: Page,
  buttons: {
    play?: AuthoredElement;
    stop?: AuthoredElement;
    record?: AuthoredElement;
    rewind?: AuthoredElement;
    forward?: AuthoredElement;
    cycle?: AuthoredElement;
  },
) {
  const transport = page.mHostAccess.mTransport.mValue;
  if (buttons.play) page.makeValueBinding(surfaceValue(buttons.play), transport.mStart).setTypeToggle();
  if (buttons.stop) page.makeValueBinding(surfaceValue(buttons.stop), transport.mStop).setTypeToggle();
  if (buttons.record) page.makeValueBinding(surfaceValue(buttons.record), transport.mRecord).setTypeToggle();
  if (buttons.rewind) page.makeValueBinding(surfaceValue(buttons.rewind), transport.mRewind);
  if (buttons.forward) page.makeValueBinding(surfaceValue(buttons.forward), transport.mForward);
  if (buttons.cycle) page.makeValueBinding(surfaceValue(buttons.cycle), transport.mCycleActive).setTypeToggle();
}

/** Maps controls to named Cubase commands, given `[element, category, command]` entries. */
export function mapCommands(page: Page, entries: Array<[AuthoredElement, string, string]>) {
  for (const [element, category, command] of entries) {
    page.makeCommandBinding(surfaceValue(element), category, command);
  }
}
