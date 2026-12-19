import { ControlSectionSurfaceElements } from "/device-configs";
import { makeTrackedCommandBinding } from "./commandAvailability";
import { MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { setLedBlinkGate } from "/midi/ledBlink";
import { GlobalState } from "/state";

/**
 * Sub pages of the "Jog Wheel" sub page area, exposed so encoder pages can temporarily override
 * the wheel behaviour (the Plug-In page turns the wheel into a plugin parameter bank scroll).
 */
export const jogWheelSubPages: {
  scrub?: MR_SubPage;
  jog?: MR_SubPage;
  overrideSubPage?: MR_SubPage;
} = {};

/**
 * Sets LED states for buttons that change behavior when Shift is held.
 */
function setShiftableButtonsLedValues(
  controlSectionElements: ControlSectionSurfaceElements,
  context: MR_ActiveDevice,
  value: number,
) {
  const buttons = controlSectionElements.buttons;
  const shiftableButtons = [
    buttons.edit,
    buttons.modify.undo,
    buttons.modify.save,
    buttons.utility.soloDefeat,
    buttons.transport.left,
    buttons.transport.right,
    buttons.transport.rewind,
    buttons.transport.forward,
    buttons.navigation.bank.left,
    buttons.display,
  ];
  for (const button of shiftableButtons) {
    button.setLedValue(context, value);
  }
}

export function bindMouseValueControl(page: MR_FactoryMappingPage, device: MainDevice) {
  // Hardcoded to the Sends button for QCon Pro X
  const button = device.controlSectionElements.buttons.automation.sends; 
  
  const subPageArea = page.makeSubPageArea("Cursor Value Control"); 
  const inactiveSubpage = subPageArea.makeSubPage("Cursor Value Control Inactive");
  const activeSubpage = subPageArea.makeSubPage("Cursor Value Control Active"); 

  const jogWheel = device.controlSectionElements.jogWheel; 

  activeSubpage.mOnActivate = (context) => {
    button.setLedValue(context, 1);
    jogWheel.mKnobModeEnabledValue.setProcessValue(context, 1); 
  };

  inactiveSubpage.mOnActivate = (context) => {
    button.setLedValue(context, 0); 
    jogWheel.mKnobModeEnabledValue.setProcessValue(context, 0); 
  };

  page.makeActionBinding(button.mSurfaceValue, activeSubpage.mAction.mActivate).setSubPage(inactiveSubpage); 
  page.makeActionBinding(button.mSurfaceValue, inactiveSubpage.mAction.mActivate).setSubPage(activeSubpage);

  // Use the rightmost encoder (index 7) for mouse value control
  const encoder = device.channelElements[7].encoder;
  page.makeValueBinding(encoder.mEncoderValue, page.mHostAccess.mMouseCursor.mValueUnderMouse).setSubPage(activeSubpage);
  page.makeValueBinding(encoder.mPushValue, page.mCustom.makeHostValueVariable("Undefined")).setSubPage(activeSubpage); 

  const dummyHostVariable = page.mCustom.makeHostValueVariable("dummy"); 
  page.makeValueBinding(jogWheel.mSurfaceValue, dummyHostVariable).setSubPage(inactiveSubpage); 
  page.makeValueBinding(jogWheel.mSurfaceValue, page.mHostAccess.mMouseCursor.mValueUnderMouse).setSubPage(activeSubpage);
}

export function bindControlSection(
  page: MR_FactoryMappingPage,
  device: MainDevice,
  mixerBankZone: MR_MixerBankZone,
  globalState: GlobalState,
  options: McuSurfaceOptions,
) {
  const host = page.mHostAccess;
  const controlSectionElements = device.controlSectionElements; 
  const buttons = controlSectionElements.buttons; 

  const buttonsSubPageArea = page.makeSubPageArea("Control Buttons"); 
  const regularSubPage = buttonsSubPageArea.makeSubPage("Regular");
  const shiftSubPage = buttonsSubPageArea.makeSubPage("Shift"); 

  globalState.isShiftModeActive.addOnChangeCallback((context, value, mapping) => {
    (value ? shiftSubPage : regularSubPage).mAction.mActivate.trigger(mapping!); 
    setShiftableButtonsLedValues(controlSectionElements, context, +value); 
  });

  // Flip button logic 
  globalState.isFlipModeActive.addOnChangeCallback((context, value) => {
    buttons.flip.setLedValue(context, +value); 
  });

  // Display mode and Scribble Strip Row Flip 
  page.makeValueBinding(buttons.display.mSurfaceValue, page.mCustom.makeHostValueVariable("Display Name/Value"))
    .setSubPage(regularSubPage).mOnValueChange = (context, mapping, value) => {
    if (value) globalState.isValueDisplayModeActive.toggle(context);
  };

  page.makeValueBinding(buttons.display.mSurfaceValue, page.mCustom.makeHostValueVariable("Flip Display Rows"))
    .setSubPage(shiftSubPage).mOnValueChange = (context, mapping, value) => {
    if (value) globalState.areDisplayRowsFlipped.toggle(context);
  };

  // SMPTE/Beats button 
  makeTrackedCommandBinding(page, buttons.timeMode.mSurfaceValue, "Transport", "Exchange Time Formats").setSubPage(regularSubPage);

  // Visibility Presets (Buttons 1-8) were mapped to the hidden, un-MIDI-bound `buttons.number`
  // elements (the physical buttons are bound to Layer 2 notes instead, see midi/index.ts) — those
  // bindings were dead, so they were removed (API 1.3 candidate #1 cleanup).

  // Edit / Close Plugin Windows 
  makeTrackedCommandBinding(page, buttons.edit.mSurfaceValue, "Edit", "Edit Channel Settings").setSubPage(regularSubPage);
  makeTrackedCommandBinding(page, buttons.edit.mSurfaceValue, "Windows", "Close All Plug-in Windows").setSubPage(shiftSubPage); 

  // Undo / History 
  makeTrackedCommandBinding(page, buttons.modify.undo.mSurfaceValue, "Edit", "Undo").setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.modify.undo.mSurfaceValue, "Edit", "History").setSubPage(shiftSubPage);
  makeTrackedCommandBinding(page, buttons.modify.redo.mSurfaceValue, "Edit", "Redo"); 

  // Save / Save New Version 
  makeTrackedCommandBinding(page, buttons.modify.save.mSurfaceValue, "File", "Save").setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.modify.save.mSurfaceValue, "File", "Save New Version").setSubPage(shiftSubPage);
  makeTrackedCommandBinding(page, buttons.modify.revert.mSurfaceValue, "File", "Revert"); 

  // Automation 
  page.makeValueBinding(buttons.automation.read.mSurfaceValue, host.mTrackSelection.mMixerChannel.mValue.mAutomationRead).setTypeToggle(); 
  page.makeValueBinding(buttons.automation.write.mSurfaceValue, host.mTrackSelection.mMixerChannel.mValue.mAutomationWrite).setTypeToggle(); 
  makeTrackedCommandBinding(page, buttons.automation.project.mSurfaceValue, "Project", "Bring To Front"); 
  makeTrackedCommandBinding(page, buttons.automation.mixer.mSurfaceValue, "Devices", "Mixer");

  // Fader Motor Toggle 
  page.makeValueBinding(buttons.automation.motor.mSurfaceValue, page.mCustom.makeHostValueVariable("Disable/Enable Fader Motors")).mOnValueChange = (context, _mapping, value) => {
    if (value) globalState.areMotorsActive.toggle(context);
  };
  globalState.areMotorsActive.addOnChangeCallback((context, value) => {
    buttons.automation.motor.setLedValue(context, +value); 
  });

  // MixConsole History Undo/Redo 
  makeTrackedCommandBinding(page, buttons.utility.instrument.mSurfaceValue, "MixConsole History", "Undo MixConsole Step"); 
  makeTrackedCommandBinding(page, buttons.utility.main.mSurfaceValue, "MixConsole History", "Redo MixConsole Step");

  // Solo Defeat / Unmute All 
  makeTrackedCommandBinding(page, buttons.utility.soloDefeat.mSurfaceValue, "Edit", "Deactivate All Solo").setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.utility.soloDefeat.mSurfaceValue, "Edit", "Unmute All").setSubPage(shiftSubPage);

  // Transport & Locators 
  const mTrans = host.mTransport; 
  makeTrackedCommandBinding(page, buttons.transport.left.mSurfaceValue, "Transport", "To Left Locator").setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.transport.left.mSurfaceValue, "Transport", "Set Left Locator").setSubPage(shiftSubPage);
  makeTrackedCommandBinding(page, buttons.transport.right.mSurfaceValue, "Transport", "To Right Locator").setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.transport.right.mSurfaceValue, "Transport", "Set Right Locator").setSubPage(shiftSubPage); 
  
  page.makeValueBinding(buttons.transport.cycle.mSurfaceValue, mTrans.mValue.mCycleActive).setTypeToggle(); 
  makeTrackedCommandBinding(page, buttons.transport.punch.mSurfaceValue, "Transport", "Auto Punch In");
  makeTrackedCommandBinding(page, buttons.transport.markers.previous.mSurfaceValue, "Transport", "Locate Previous Marker"); 
  makeTrackedCommandBinding(page, buttons.transport.markers.add.mSurfaceValue, "Transport", "Insert Marker"); 
  makeTrackedCommandBinding(page, buttons.transport.markers.next.mSurfaceValue, "Transport", "Locate Next Marker");

  // Rewind / Forward 
  page.makeValueBinding(buttons.transport.rewind.mSurfaceValue, mTrans.mValue.mRewind).setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.transport.rewind.mSurfaceValue, "Transport", "Return to Zero").setSubPage(shiftSubPage); 
  page.makeValueBinding(buttons.transport.forward.mSurfaceValue, mTrans.mValue.mForward).setSubPage(regularSubPage); 
  makeTrackedCommandBinding(page, buttons.transport.forward.mSurfaceValue, "Transport", "Goto End").setSubPage(shiftSubPage);

  page.makeValueBinding(buttons.transport.stop.mSurfaceValue, mTrans.mValue.mStop).setTypeToggle(); 
  page.makeValueBinding(buttons.transport.play.mSurfaceValue, mTrans.mValue.mStart).setTypeToggle(); 
  page.makeValueBinding(buttons.transport.record.mSurfaceValue, mTrans.mValue.mRecord).setTypeToggle();
  // The Record button LED blinks while recording is active — but only while the transport is
  // actually running (the LED is binary, so this is the closest a "recording" indication can get to
  // a dimmed LED — see docs/led-blink-findings.md).
  buttons.transport.record.setBlinkWhenOn(true);

  // The blink gate: registered LEDs only blink while recording is actually happening, i.e. the
  // transport is running (mStart = "Indicates if transport has been started") AND record is
  // engaged (mRecord). During plain playback or while stopped they show their normal solid state.
  let isTransportRunning = false;
  let isRecordEngaged = false;
  const updateBlinkGate = () => setLedBlinkGate(isTransportRunning && isRecordEngaged);
  mTrans.mValue.mStart.mOnProcessValueChange = (_context, _mapping, value) => {
    isTransportRunning = Boolean(value);
    updateBlinkGate();
  };
  mTrans.mValue.mRecord.mOnProcessValueChange = (_context, _mapping, value) => {
    isRecordEngaged = Boolean(value);
    updateBlinkGate();
  };

  // Banking and Channel Navigation 
  const bank = buttons.navigation.bank;
  const channel = buttons.navigation.channel;
  page.makeActionBinding(bank.left.mSurfaceValue, mixerBankZone.mAction.mPrevBank).setSubPage(regularSubPage); 
  page.makeActionBinding(bank.left.mSurfaceValue, mixerBankZone.mAction.mResetBank).setSubPage(shiftSubPage); 
  page.makeActionBinding(bank.right.mSurfaceValue, mixerBankZone.mAction.mNextBank); 
  page.makeActionBinding(channel.left.mSurfaceValue, mixerBankZone.mAction.mShiftLeft); 
  page.makeActionBinding(channel.right.mSurfaceValue, mixerBankZone.mAction.mShiftRight);

  // Jog Wheel / Scrub 
  const jogSubPageArea = page.makeSubPageArea("Jog Wheel");
  const scrubSubPage = jogSubPageArea.makeSubPage("Scrub"); 
  const jogSubPage = jogSubPageArea.makeSubPage("Jog");
  const overrideSubPage = jogSubPageArea.makeSubPage("Jog Wheel Overridden");
  jogWheelSubPages.scrub = scrubSubPage;
  jogWheelSubPages.jog = jogSubPage;
  jogWheelSubPages.overrideSubPage = overrideSubPage;
  const scrubButton = controlSectionElements.buttons.scrub; 

  // Explicit toggle between the Scrub and Jog sub pages (instead of cycling the whole area, so
  // the override sub page is only entered programmatically by the Plug-In encoder page).
  page.makeActionBinding(scrubButton.mSurfaceValue, jogSubPage.mAction.mActivate).setSubPage(scrubSubPage);
  page.makeActionBinding(scrubButton.mSurfaceValue, scrubSubPage.mAction.mActivate).setSubPage(jogSubPage);

  jogSubPage.mOnActivate = (context) => scrubButton.setLedValue(context, 1); 
  scrubSubPage.mOnActivate = (context) => scrubButton.setLedValue(context, 0);

  const jogLeft = controlSectionElements.jogWheel.mJogLeftValue; 
  const jogRight = controlSectionElements.jogWheel.mJogRightValue; 
  makeTrackedCommandBinding(page, jogLeft, "Transport", "Jog Left").setSubPage(jogSubPage); 
  makeTrackedCommandBinding(page, jogRight, "Transport", "Jog Right").setSubPage(jogSubPage);
  makeTrackedCommandBinding(page, jogLeft, "Transport", "Nudge Cursor Left").setSubPage(scrubSubPage); 
  makeTrackedCommandBinding(page, jogRight, "Transport", "Nudge Cursor Right").setSubPage(scrubSubPage);

  // Navigation Directions and Zoom 
  const dirSubPageArea = page.makeSubPageArea("Direction Buttons"); 
  const navigateSubPage = dirSubPageArea.makeSubPage("Navigate"); 
  const zoomSubPage = dirSubPageArea.makeSubPage("Zoom");

  zoomSubPage.mOnActivate = (context) => buttons.navigation.directions.center.setLedValue(context, 1); 
  navigateSubPage.mOnActivate = (context) => buttons.navigation.directions.center.setLedValue(context, 0); 

  const dirs = buttons.navigation.directions;
  makeTrackedCommandBinding(page, dirs.up.mSurfaceValue, "Navigate", "Up").setSubPage(navigateSubPage); 
  makeTrackedCommandBinding(page, dirs.up.mSurfaceValue, "Zoom", "Zoom Out Vertically").setSubPage(zoomSubPage); 
  makeTrackedCommandBinding(page, dirs.down.mSurfaceValue, "Navigate", "Down").setSubPage(navigateSubPage); 
  makeTrackedCommandBinding(page, dirs.down.mSurfaceValue, "Zoom", "Zoom In Vertically").setSubPage(zoomSubPage); 
  makeTrackedCommandBinding(page, dirs.left.mSurfaceValue, "Navigate", "Left").setSubPage(navigateSubPage);
  makeTrackedCommandBinding(page, dirs.left.mSurfaceValue, "Zoom", "Zoom Out").setSubPage(zoomSubPage); 
  makeTrackedCommandBinding(page, dirs.right.mSurfaceValue, "Navigate", "Right").setSubPage(navigateSubPage); 
  makeTrackedCommandBinding(page, dirs.right.mSurfaceValue, "Zoom", "Zoom In").setSubPage(zoomSubPage);

  if (!options.disableJogWheelZoom) { 
    makeTrackedCommandBinding(page, jogLeft, "Zoom", "Zoom Out").setSubPage(zoomSubPage); 
    makeTrackedCommandBinding(page, jogRight, "Zoom", "Zoom In").setSubPage(zoomSubPage); 
  }

  page.makeActionBinding(dirs.center.mSurfaceValue, dirSubPageArea.mAction.mNext);

  // Global Shift handling 
  page.makeActionBinding(buttons.utility.shift.mSurfaceValue, shiftSubPage.mAction.mActivate).mOnValueChange = (context, mapping, value) => {
    globalState.isShiftModeActive.set(context, Boolean(value), mapping);
  };
}