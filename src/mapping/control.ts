import { ControlSectionSurfaceElements } from "/device-configs";
import { LedButton } from "/decorators/surface-elements/LedButton";
import { makeTrackedCommandBinding } from "./commandAvailability";
import { isScrubButtonOwnedByView } from "./jogWheelGate";
import { MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { setBlinkTempoBPM, setLedBlinkGate } from "/midi/ledBlink";
import { GlobalState } from "/state";
import { LifecycleCallbacks, TimerUtils } from "/util";

/**
 * Last selected Jog Wheel sub page mode ("scrub" = Scrub button LED off, "jog" = on). Encoder views
 * that take over the SCRUB button (Plug-In page, multi-page encoder views) use this to restore the
 * LED when they deactivate.
 */
export const jogWheelState: { mode: "scrub" | "jog" } = { mode: "scrub" };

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

export function bindControlSection(
  page: MR_FactoryMappingPage,
  device: MainDevice,
  mixerBankZone: MR_MixerBankZone,
  globalState: GlobalState,
  options: McuSurfaceOptions,
  timerUtils: TimerUtils,
  lifecycleCallbacks: LifecycleCallbacks,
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

  // Sends button: general TAB ("Show Next Tab"; Shift = "Show Previous Tab"), context-dependent —
  // cycles through the tabs of the focused window (was the mouse-value-control toggle). Each press
  // pulses a rotating pool of hidden trigger variables (a fresh 0→1 edge every press, so quick
  // repeated presses all fire — a single variable can miss presses while its reset is pending).
  // Cubase's Show Next/Previous Tab commands clamp at the first/last tab; when `canPerform`
  // reports the command unavailable at the boundary, we wrap around by stepping back (or forward)
  // with the opposite command until the other end is reached.
  {
    const surface = device.surface;
    if (surface) {
      const poolSize = 16;
      const nextTabVariables: MR_SurfaceCustomValueVariable[] = [];
      const previousTabVariables: MR_SurfaceCustomValueVariable[] = [];
      let nextTabBinding: MR_CommandBinding | undefined;
      let previousTabBinding: MR_CommandBinding | undefined;
      for (let i = 0; i < poolSize; i++) {
        const nextVariable = surface.makeCustomValueVariable("sendsNextTabTrigger" + i);
        const previousVariable = surface.makeCustomValueVariable("sendsPrevTabTrigger" + i);
        const nb = page.makeCommandBinding(nextVariable, "Window Zones", "Show Next Tab");
        const pb = page.makeCommandBinding(previousVariable, "Window Zones", "Show Previous Tab");
        if (i === 0) {
          nextTabBinding = nb;
          previousTabBinding = pb;
        }
        nextTabVariables.push(nextVariable);
        previousTabVariables.push(previousVariable);
      }
      // The SENDS button is the dedicated TAB button: keep its LED lit permanently (after the
      // activation LED reset).
      lifecycleCallbacks.addActivationCallback((context) => {
        buttons.automation.sends.setLedValue(context, 1);
      });
      let sendsTabPulseCounter = 0;
      let sendsTabBurstCounter = 0;
      const pulseOne = (
        context: MR_ActiveDevice,
        isPrevious: boolean,
        logLabel: string,
      ) => {
        const pool = isPrevious ? previousTabVariables : nextTabVariables;
        const variable = pool[sendsTabPulseCounter % poolSize];
        const pulseId = ++sendsTabPulseCounter;
        timerUtils.setTimeout(
          context,
          "sendsTab_" + pulseId,
          (timeoutContext) => {
            console.log("[sends-tab] " + logLabel + " #" + pulseId);
            variable.setProcessValue(timeoutContext, 1);
            timerUtils.setTimeout(
              timeoutContext,
              "sendsTabReset_" + pulseId,
              (resetContext) => {
                variable.setProcessValue(resetContext, 0);
              },
              0.09,
            );
          },
          0,
        );
      };
      const wrapBurst = (
        context: MR_ActiveDevice,
        isPrevious: boolean,
        remaining: number,
      ) => {
        if (remaining <= 0) {
          return;
        }
        pulseOne(
          context,
          isPrevious,
          isPrevious ? "wrap Show Previous Tab" : "wrap Show Next Tab",
        );
        const burstId = ++sendsTabBurstCounter;
        timerUtils.setTimeout(
          context,
          "sendsTabBurst_" + burstId,
          (timeoutContext) => wrapBurst(timeoutContext, isPrevious, remaining - 1),
          0.07,
        );
      };
      buttons.automation.sends.addPressCallback((context) => {
        const isPrevious = Boolean(globalState.isShiftModeActive.get(context));
        let canNext = true;
        let canPrevious = true;
        const mapping = globalState.getActiveMapping(context);
        try {
          if (mapping) {
            canNext = nextTabBinding ? Boolean(nextTabBinding.canPerform(mapping)) : true;
            canPrevious = previousTabBinding
              ? Boolean(previousTabBinding.canPerform(mapping))
              : true;
          }
        } catch (error) {
          canNext = true;
          canPrevious = true;
        }
        console.log(
          "[sends-tab] press " +
            (isPrevious ? "prev" : "next") +
            " canNext=" +
            canNext +
            " canPrev=" +
            canPrevious,
        );
        if (!isPrevious && mapping && !canNext && canPrevious) {
          console.log("[sends-tab] at last tab -> wrap to first");
          wrapBurst(context, true, 16);
          return;
        }
        if (isPrevious && mapping && !canPrevious && canNext) {
          console.log("[sends-tab] at first tab -> wrap to last");
          wrapBurst(context, false, 16);
          return;
        }
        pulseOne(context, isPrevious, isPrevious ? "Show Previous Tab" : "Show Next Tab");
      });
    }
  }

  // Function buttons F1-F8 (notes 54-61) = editing tools; Layer-2 F1-F8 (notes 62-69) = Mixer
  // visibility toggles + Expand: Channel Strip (unfold). No Shift variants.
  {
    const layer2Buttons: LedButton[] =
      (device.customElements as { functionLayer2?: LedButton[] }).functionLayer2 ?? [];
    const bindFunctionButton = (
      button: LedButton | undefined,
      category: string,
      command: string,
    ) => {
      if (!button) {
        return;
      }
      makeTrackedCommandBinding(page, button.mSurfaceValue, category, command).setSubPage(
        regularSubPage,
      );
    };

    // Layer 1: F1 = downmix preset cycle, F2 = Redline Monitor (Control Room insert bypass),
    // F3 = cycle the ruler display format (Bars+Beats → Seconds → Timecode → …), F4 = snap on/off, F5/F6 = track folding,
    // F7 = show automation (F8 is unassigned).
    bindFunctionButton(buttons.function[0], "Control Room", "Switch: Folddown Select");
    // F1 LED = lit while the active downmix preset is the mono one. The Control Room host value
    // `mSelectNextDownmixPresetValue` reports the current downmix preset as its display value
    // (e.g. "Mono Downmix"); the LED starts off and follows the host from then on.
    try {
      const downmixPresetValue = host.mControlRoom.mSelectNextDownmixPresetValue;
      downmixPresetValue.mOnDisplayValueChange = (context, _mapping, value, units) => {
        const text = String(value || "");
        const isMono = /mono/i.test(text);
        buttons.function[0]?.setLedValue(context, isMono ? 1 : 0);
        console.log(
          "[f1] downmix preset display: " + text + " (" + String(units || "") + ") -> LED " +
            (isMono ? "on" : "off"),
        );
      };
      downmixPresetValue.mOnTitleChange = (_context, _mapping, objectTitle, valueTitle) => {
        console.log("[f1] downmix preset title: " + objectTitle + " / " + valueTitle);
      };
    } catch (error) {
      console.log("[f1] downmix preset LED setup failed: " + error);
    }
    if (buttons.function[1]) {
      page
        .makeValueBinding(
          buttons.function[1].mSurfaceValue,
          host.mControlRoom.mMainChannel.mBypassInserts,
        )
        .setSubPage(regularSubPage)
        .setTypeToggle();
    }
    if (buttons.function[2] && device.surface) {
      // F3 = cycle the ruler display format (Bars+Beats → Seconds → Timecode → …). The host's
      // `Edit / Ruler Display Format` command advances the format; command bindings cannot be
      // triggered programmatically (see the UI scaling control), so each press pulses the next
      // variable of a rotating pool (a fresh 0→1 edge every press, so quick repeated presses all
      // fire).
      const poolSize = 4;
      const rulerFormatVariables: MR_SurfaceCustomValueVariable[] = [];
      for (let i = 0; i < poolSize; i++) {
        const variable = device.surface.makeCustomValueVariable("f3RulerFormatTrigger" + i);
        page.makeCommandBinding(variable, "Edit", "Ruler Display Format");
        rulerFormatVariables.push(variable);
      }
      let rulerPulseCounter = 0;
      buttons.function[2].addPressCallback((context) => {
        const variable = rulerFormatVariables[rulerPulseCounter % poolSize];
        const pulseId = ++rulerPulseCounter;
        timerUtils.setTimeout(
          context,
          "f3Ruler_" + pulseId,
          (timeoutContext) => {
            console.log("[f3] Ruler Display Format #" + pulseId);
            variable.setProcessValue(timeoutContext, 1);
            timerUtils.setTimeout(
              timeoutContext,
              "f3RulerReset_" + pulseId,
              (resetContext) => {
                variable.setProcessValue(resetContext, 0);
              },
              0.075,
            );
          },
          0,
        );
      });
    }
    bindFunctionButton(buttons.function[3], "Edit", "Snap On/Off");
    bindFunctionButton(buttons.function[4], "Project", "Folding: Toggle Tracks");
    bindFunctionButton(buttons.function[5], "Project", "Folding: Toggle Selected Track");
    bindFunctionButton(buttons.function[6], "Automation", "Show Automation");

    // Layer 2: Mixer visibility toggles + unfold (Expand: Channel Strip).
    const layer2: string[] = [
      "Views: Channel Strip",
      "Views: EQs",
      "Views: Inserts",
      "Views: Sends",
      "Views: Quick Controls",
      "Views: Routing",
      "Views: Cue Sends",
      "Expand: Channel Strip",
    ];
    layer2.forEach((command, index) => {
      bindFunctionButton(layer2Buttons[index], "Mixer", command);
    });
  }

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

  // Tempo for tempo-synced LED blinking (default 120 BPM until the host reports the project tempo).
  host.mTransport.mTimeDisplay.mOnChangeTempoBPM = (_context, _mapping, tempoBPM) => {
    if (tempoBPM > 0) {
      setBlinkTempoBPM(tempoBPM);
      console.log("[blink] tempo=" + tempoBPM + " BPM");
    }
  };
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
  makeTrackedCommandBinding(page, buttons.transport.markers.previous.mSurfaceValue, "Transport", "Locate Previous Marker").setSubPage(regularSubPage);
  makeTrackedCommandBinding(page, buttons.transport.markers.previous.mSurfaceValue, "Marker", "Insert Marker").setSubPage(shiftSubPage);
  buttons.transport.markers.previous.addPressCallback((context) => {
    if (globalState.isShiftModeActive.get(context)) {
      console.log("[markers] Insert Marker pressed (Shift + Prev)");
    }
  });
  makeTrackedCommandBinding(page, buttons.transport.markers.next.mSurfaceValue, "Transport", "Locate Next Marker").setSubPage(regularSubPage);
  makeTrackedCommandBinding(page, buttons.transport.markers.next.mSurfaceValue, "Marker", "Insert Cycle Marker").setSubPage(shiftSubPage);
  buttons.transport.markers.next.addPressCallback((context) => {
    if (globalState.isShiftModeActive.get(context)) {
      console.log("[markers] Insert Cycle Marker pressed (Shift + Next)");
    }
  });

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
  // Record blinks while recording is actually happening (recording gate), tempo-synced: one full
  // blink per project-tempo beat (see `/midi/ledBlink`).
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
  const scrubButton = controlSectionElements.buttons.scrub; 

  jogSubPage.mOnActivate = (context) => {
    jogWheelState.mode = "jog";
    scrubButton.setLedValue(context, 1);
  };
  scrubSubPage.mOnActivate = (context) => {
    jogWheelState.mode = "scrub";
    scrubButton.setLedValue(context, 0);
  };

  // Toggle between Scrub and Jog modes on press. Encoder views that use the wheel for their own
  // paging (Plug-In page, multi-page views) own the SCRUB button and handle it themselves.
  scrubButton.addPressCallback((context) => {
    if (isScrubButtonOwnedByView(context)) {
      return;
    }
    const target = jogWheelState.mode === "scrub" ? jogSubPage : scrubSubPage;
    const mapping = globalState.getActiveMapping(context);
    if (!mapping) {
      return;
    }
    try {
      target.mAction.mActivate.trigger(mapping);
    } catch (error) {
      console.log("[control] scrub mode switch failed: " + error);
    }
  });

  // Host Jog / Nudge / Zoom commands listen on the JogWheel's command outputs (not the raw event
  // outputs), so encoder views that suppress the wheel can keep using it for page scrolling without
  // any scrubbing/jogging of the project.
  const jogLeft = controlSectionElements.jogWheel.mJogCommandLeftValue; 
  const jogRight = controlSectionElements.jogWheel.mJogCommandRightValue; 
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