import { bindControlSection, bindMouseValueControl } from "./control";
import { bindEncoders } from "./encoders";
import { Device, MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { startLedBlinkTicker } from "/midi/ledBlink";
import { SegmentDisplayManager } from "/midi/managers/SegmentDisplayManager";
import { GlobalState } from "/state";
import { ContextVariable, LifecycleCallbacks, TimerUtils } from "/util";

export function makeHostMapping(
  page: MR_FactoryMappingPage,
  devices: Device[],
  segmentDisplayManager: SegmentDisplayManager,
  globalState: GlobalState,
  lifecycleCallbacks: LifecycleCallbacks,
  options: McuSurfaceOptions,
  timerUtils: TimerUtils,
) {
  startLedBlinkTicker(page, timerUtils);

  // Mixer channels
  const mixerBankZone = page.mHostAccess.mMixConsole.makeMixerBankZone();
  for (const [configName, methodNamePart] of Object.entries(<const>{
    audio: "Audio",
    instrument: "Instrument",
    sampler: "Sampler",
    midi: "MIDI",
    fx: "FX",
    group: "Group",
    vca: "VCA",
    input: "Input",
    output: "Output",
  })) {
    if (!options.channelVisibility[configName]) {
      mixerBankZone[`exclude${methodNamePart}Channels`]();
    }
  }

  mixerBankZone.setFollowVisibility(true);

  // Solo state of the banked channels: the Solo ("Deactivate All Solo") button blinks while at
  // least one banked channel is soloed, and its LED is lit while Shift is held or a solo is
  // active. Note: only channels currently in the mixer bank are observable via `mValue.mSolo`.
  const channelSoloStates: boolean[] = [];
  let anyChannelSoloed = false;
  let soloDefeatLedOn = false;
  const updateSoloDefeatLed = (context: MR_ActiveDevice) => {
    anyChannelSoloed = false;
    for (let i = 0; i < channelSoloStates.length; i++) {
      if (channelSoloStates[i]) {
        anyChannelSoloed = true;
        break;
      }
    }
    const ledOn = anyChannelSoloed || Boolean(globalState.isShiftModeActive.get(context));
    if (ledOn !== soloDefeatLedOn) {
      soloDefeatLedOn = ledOn;
      console.log("[solo] ledOn -> " + ledOn + " (soloed=" + anyChannelSoloed + ")");
    }
    for (const device of devices) {
      if (device instanceof MainDevice) {
        device.controlSectionElements.buttons.utility.soloDefeat.setLedValue(context, ledOn ? 1 : 0);
      }
    }
  };

  const mixerBankChannels = devices
  .flatMap((device) => device.channelElements)
  .map((channelElements, channelIndex) => {
    const channel = mixerBankZone.makeMixerBankChannel();

    // WORKAROUND: Running this block twice keeps mOnTitleChange and 
    // mOnColorChange working during banking 
    for (let i = 0; i < 2; i++) { 
      // 1. Scribble strips 
      page.makeValueBinding(channelElements.scribbleStrip.trackTitle, channel.mValue.mVolume);
    }

    // 2. VU Meter 
    page.makeValueBinding(channelElements.vuMeter, channel.mValue.mVUMeter);

    // 3. Buttons
    const buttons = channelElements.buttons;
    page.makeValueBinding(buttons.record.mSurfaceValue, channel.mValue.mRecordEnable).setTypeToggle();
    // Record-enable buttons blink while the transport is running (gated in `/midi/ledBlink`).
    buttons.record.setBlinkWhenOn(true);
    page.makeValueBinding(buttons.solo.mSurfaceValue, channel.mValue.mSolo).setTypeToggle();
    // Solo state for the Solo-button blink: the bound surface value callback fires on solo state
    // changes (host/mouse and button presses); the host value callback is kept as an extra trigger.
    buttons.solo.onSurfaceValueChange.addCallback((context, value) => {
      channelSoloStates[channelIndex] = Boolean(value);
      updateSoloDefeatLed(context);
    });
    channel.mValue.mSolo.mOnProcessValueChange = (context, _mapping, value) => {
      channelSoloStates[channelIndex] = Boolean(value);
      updateSoloDefeatLed(context);
    };
    page.makeValueBinding(buttons.mute.mSurfaceValue, channel.mValue.mMute).setTypeToggle();
    page.makeValueBinding(buttons.select.mSurfaceValue, channel.mValue.mSelected).setTypeToggle();

    // 4. Fader
    // Note: fader touch used to trigger the `Mixer » Meters: Reset` command as a peak-display
    // workaround. That reset the peak hold of every Mixer meter whenever a fader was touched;
    // the peak display is now refreshed on banking instead (bug log S2, S4).
    page.makeValueBinding(channelElements.fader.mSurfaceValue, channel.mValue.mVolume);

    // 5. Peak level display (Specific to QCon Pro X setup)
    if (channelElements.scribbleStrip.meterPeakLevel) {
      page.makeValueBinding(
        channelElements.scribbleStrip.meterPeakLevel,
        channel.mValue.mVUMeterPeak
      );
    }

    return channel;
  });

  // The Solo ("Deactivate All Solo") button blinks while any banked channel is soloed: the blink
  // ticker uses the per-button gate override (see `setBlinkWhenOn` / `/midi/ledBlink`).
  for (const device of devices) {
    if (device instanceof MainDevice) {
      device.controlSectionElements.buttons.utility.soloDefeat.setBlinkWhenOn(
        true,
        () => anyChannelSoloed,
      );
    }
  }
  globalState.isShiftModeActive.addOnChangeCallback((context) => {
    updateSoloDefeatLed(context);
  });
  // TEMP button/LED sweep: after activation, lights every control-section button note (40..101)
  // once in order, logging note + label so the physical layout / LED notes can be verified.
  const controlSectionButtonLabels = [
    "Track", "Send", "Pan", "PlugIn", "EQ", "Instrument",
    "BankLeft", "BankRight", "ChannelLeft", "ChannelRight",
    "Flip", "Edit", "Display", "TimeMode",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8",
    "F9", "F10", "F11", "F12", "F13", "F14", "F15", "F16",
    "Undo", "Redo", "Save", "Revert",
    "Read", "Write", "Sends", "Project", "Mixer", "Motor",
    "UtilityInstrument", "UtilityMain", "SoloDefeat", "Shift",
    "TransportLeft", "TransportRight", "Cycle", "Punch",
    "MarkerPrev", "MarkerAdd", "MarkerNext",
    "Rewind", "Forward", "Stop", "Play", "Record",
    "DirUp", "DirDown", "DirLeft", "DirRight", "DirCenter", "Scrub",
  ];
  const btnSweepSend = (
    ctx: MR_ActiveDevice,
    note: number,
    velocity: number,
    channel: number,
  ) => {
    for (const device of devices) {
      if (device instanceof MainDevice) {
        device.ports.output.sendNoteOn(ctx, note, velocity, channel);
      }
    }
  };
  const runNoteSweep = (
    context: MR_ActiveDevice,
    notes: number[],
    interval: number,
    tag: string,
    labelFor: (note: number) => string,
    onDone: (ctx: MR_ActiveDevice) => void,
  ) => {
    let index = 0;
    const step = (ctx: MR_ActiveDevice) => {
      if (index > 0) {
        btnSweepSend(ctx, notes[index - 1], 0, 0);
      }
      if (index >= notes.length) {
        console.log("[" + tag + "] sweep done");
        onDone(ctx);
        return;
      }
      const note = notes[index];
      console.log("[" + tag + "] " + labelFor(note));
      btnSweepSend(ctx, note, 1, 0);
      index++;
      // Unique timeout ID per step: the timer tick deletes the entry after invoking the callback,
      // which would remove a timeout re-registered under the same ID.
      timerUtils.setTimeout(ctx, tag + index, (next) => step(next), interval);
    };
    step(context);
  };
  lifecycleCallbacks.addActivationCallback((context) => {
    updateSoloDefeatLed(context);
    timerUtils.setTimeout(
      context,
      "btnTestStart",
      (startContext) => {
        // Extended sweep (the 40..101 control-section sweep was run in the previous diagnostic
        // build): all remaining notes 0..39 and 102..127, then note 82 on MIDI channels 1..15.
        const otherNotes: number[] = [];
        for (let n = 0; n <= 39; n++) {
          otherNotes.push(n);
        }
        for (let n = 102; n <= 127; n++) {
          otherNotes.push(n);
        }
        runNoteSweep(
          startContext,
          otherNotes,
          0.5,
          "btn-test2",
          (note) => "note " + note,
          (afterNotes) => {
            let channel = 1;
            const stepChannel = (cctx: MR_ActiveDevice) => {
              if (channel > 15) {
                console.log("[btn-test3] channel sweep done");
                return;
              }
              const ch = channel++;
              console.log("[btn-test3] note 82 channel " + ch);
              btnSweepSend(cctx, 82, 1, ch);
              timerUtils.setTimeout(
                cctx,
                "btnTest3_" + ch,
                (nextContext) => {
                  btnSweepSend(nextContext, 82, 0, ch);
                  stepChannel(nextContext);
                },
                0.5,
              );
            };
            stepChannel(afterNotes);
          },
        );
      },
      2.5,
    );
  });

  // The main output channel ("Stereo Out"). This is the same idiom the Cubase factory scripts use:
  // a dedicated mixer bank zone restricted to output channels, whose first bank channel is the
  // main output (bug log S6).
  const mainChannel = page.mHostAccess.mMixConsole
    .makeMixerBankZone("Stereo Out")
    .includeOutputChannels()
    .makeMixerBankChannel();

  for (const device of devices) {
    if (device instanceof MainDevice) {
      const controlSectionElements = device.controlSectionElements;
      const masterManager = device.masterTextManager;
      const mainFader = controlSectionElements.mainFader;

      // 1. Bind Parameter Name (Truncates "Volume" to "Vol")
      mainChannel.mValue.mVolume.mOnTitleChange = (ctx, mapping, t1, t2) => {
        masterManager.onFaderParameterNameChange(ctx, t1 || t2 || "Volume");
      };

      // 2. Bind Fader Value (e.g., "-3.2 dB")
      mainFader.mSurfaceValue.mOnDisplayValueChange = (ctx, val) => {
        masterManager.onFaderParameterValueChange(ctx, String(val));
      };

      // 3. Bind Fader Touch state to trigger the value display
      mainFader.onTouchedValueChangeCallbacks.addCallback((ctx, touched) => {
        masterManager.onFaderTouchedChange(ctx, Boolean(touched));
      });

      // 4. Bind the Peak Level so Cubase actively sends data
      page.makeValueBinding(device.masterMeterPeakLevel, mainChannel.mValue.mVUMeterPeak);
      
      device.masterMeterPeakLevel.mOnDisplayValueChange = (ctx, val) => {
        if (!val || val.trim() === "") {
          masterManager.onMeterPeakLevelChange(ctx, "      ");
        } else {
          masterManager.onMeterPeakLevelChange(ctx, String(val));
        }
      };

      // 5. Initialize the Master text on boot
      lifecycleCallbacks.addActivationCallback((ctx) => {
        masterManager.onChannelNameChange(ctx, "MASTER");
        masterManager.onMeterPeakLevelChange(ctx, "      "); // Clear peak display initially
      });

      // Main Fader
      page.makeValueBinding(
        controlSectionElements.mainFader.mSurfaceValue,
        options.mapMainFaderToControlRoom
          ? page.mHostAccess.mControlRoom.mMainChannel.mLevelValue
          : mainChannel.mValue.mVolume,
      );

      // Main VU Meters – true stereo: the main channel exposes a per-channel meter
      // (channel index 0 = left, 1 = right). `mValue.mVUMeter` is a single (mono) value and was
      // driving both sides with the same source (bug log S3).
      const mainVuMeters = device.controlSectionElements.mainVuMeters;
      if (mainVuMeters) {
        page.makeValueBinding(mainVuMeters.left, mainChannel.mValue.getVUChannelMeterByChannelIndex(0));
        page.makeValueBinding(mainVuMeters.right, mainChannel.mValue.getVUChannelMeterByChannelIndex(1));
      }

      // Display buttons, 1-8, Modify, Automation, Utility, Transport, Navigation, Jog wheel
      bindControlSection(page, device, mixerBankZone, globalState, options);
    }
  }

  bindEncoders(page, devices, mixerBankChannels, segmentDisplayManager, globalState, options, timerUtils);

  // Sends button (control value under cursor) – this has to be bound after encoders, as it binds an
  // encoder itself which would be masked by later encoder bindings otherwise.
  for (const device of devices) {
    if (device instanceof MainDevice) {
      bindMouseValueControl(page, device);
    }
  }

  lifecycleCallbacks.addActivationCallback((context) => {
    globalState.areMotorsActive.set(context, true);
  });

  // The `mTransportLocator.mOnChange` callback is first invoked before the device driver is
  // activated. The workaround below defers the first time display update to when the driver has
  // been activated.
  const isDriverActivated = new ContextVariable(false);
  const initialTransportLocatorPosition = new ContextVariable({ time: "", timeFormat: "" });

  lifecycleCallbacks.addActivationCallback((context) => {
    isDriverActivated.set(context, true);

    const { time, timeFormat } = initialTransportLocatorPosition.get(context);
    segmentDisplayManager.updateTime(context, time, timeFormat);

    // This is a workaround forcing the Beats/SMPTE LEDs to be set. It is required since
    // calling `myHostValue.setProcessValue()` doesn't trigger `mOnProcessValueChange` when called
    // on device driver activation.
    for (const device of devices) {
      if (device instanceof MainDevice) {
        const output = device.ports.output;
        output.sendNoteOn(context, 0x71, +/^(?:[\d]+\:){3}[\d]+$/.test(time)); // SMPTE LED
        output.sendNoteOn(context, 0x72, +/^(?:[ \d]+\.){2} \d\.[\d ]+$/.test(time)); // Beats LED
      }
    }
  });

  // Time display – once for all devices; individual devices are handled by the
  // SegmentDisplayManager
  page.mHostAccess.mTransport.mTimeDisplay.mPrimary.mTransportLocator.mOnChange = (
    context,
    mapping,
    time,
    timeFormat,
  ) => {
    if (!isDriverActivated.get(context)) {
      initialTransportLocatorPosition.set(context, { time, timeFormat });
    } else {
      segmentDisplayManager.updateTime(context, time, timeFormat);
    }
  };

  // Selected track name global state variable
  page.mHostAccess.mTrackSelection.mMixerChannel.mOnTitleChange = (
    context,
    _mapping,
    trackName,
  ) => {
    if (trackName !== globalState.selectedTrackName.get(context)) {
      globalState.selectedTrackName.set(context, trackName);
    }
  };
}