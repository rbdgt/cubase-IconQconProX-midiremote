# Cubase MIDI Remote scripts — iCON QCon Pro X (MCU) & custom surfaces

[![Latest version](https://img.shields.io/github/package-json/v/bjoluc/cubase-xtouch-midiremote)](https://github.com/bjoluc/cubase-xtouch-midiremote/releases)
<!-- ![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/bjoluc/cubase-xtouch-midiremote/build.yml) -->
<!-- ![GitHub release download count](https://img.shields.io/github/downloads/bjoluc/cubase-mcu-midiremote/total) -->
![Minimum required Cubase version](https://img.shields.io/badge/Cubase->=_v12.0.52-blue)
<!-- [![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release) -->
[![Support me on Ko-fi](https://img.shields.io/badge/%E2%98%95-Support%20me%20on%20Ko--fi-brown)](https://ko-fi.com/rbdgt)

Cubase MIDI Remote scripts: the **iCON QCon Pro X** (and Pro XS extender) surface built on the MCU
protocol, next to a generic surface scaffold for other custom controllers.

<div align="center">
  <img alt="Surface Screenshot" width="800" src="./images/surface.png">
</div>

Code forked from [bjoluc/cubase-mcu-midiremote](https://github.com/bjoluc/cubase-mcu-midiremote) and adapted specifically for the iCON QCon Pro X.

So most credits go to bjoluc for providing a good base to work from. Most of the text below is lifted quite literally from bjoluc's repository because it is also relevant for this project.

## Scope — what lives in this repo

One repository, two roles:

- **The iCON QCon Pro X surface** — the production surface: the MCU engine (`src/engine/mcu`, `src/devices`, `src/midi`, `src/mapping`) and its encoder-page layouts. The features, encoder assignments and buttons described below all belong to this surface.
- **A generic surface scaffold for custom controllers** — one folder per device, `src/surfaces/<vendor>_<device>/definition.ts`, discovered at build time by `tsup.config.ts` (one bundle per surface, exported to `…/Driver Scripts/Local/<vendor>/<device>/`). Non-MCU controllers use the `simple` engine (`src/engine/simple.ts`) with the control factories in `src/surfaces/kit.ts` and the presets in `src/mapping/presets.ts`; the first real one is the **Doepfer Drehbank** (128 absolute knobs, CC 0–127, input-only detection; `src/surfaces/doepfer_drehbank/definition.ts`, mastering surface — layout in progress); MCU-compatible surfaces use `@type mcu` with their own definition (`src/surfaces/icon_qcon-pro-x/definition.ts` is the reference). `npm run new:device -- "Vendor" "Device" [simple|mcu]` scaffolds a definition and `docs/authoring.md` is the authoring guide. Two example surfaces (**Cline Examples Fader 8** and **Knobby 4**) double as a build smoke test. `npm run verify` runs the built Pro X bundle against a mock MIDI Remote API (no hardware, no Cubase); `npm run smoke` loads every built bundle against the same mock and reports its bindings.

Controllers that keep their own standalone script (e.g. a Steinberg CC121 custom script) are not part of the MCU engine and don't need to be added here.

**Main features**

- Support for the second screen (Channel names / Peak indicator / Fader volume indicator when moving fader)
- Main Volume Leds working (mono only apparently, unfortunately)
- All 16 Function buttons (F1–F16) mapped across the two hardware layers (see **Buttons** below)
- Track-focused encoder layouts: the 8 main encoders (X) control the parameters, the extender encoders (XS) carry the view's global controls
- Tempo-synced recording blink: the Record button and the record-enable LEDs of armed channels blink while recording is actually happening
- QCon Pro XS extenders: main unit + any number of extenders, 8 channels each

**Encoder Assignments**

- The lower scribble strip row always shows track names since they are vital to using each channel's buttons and fader, regardless of the encoder assignment. Parameter page numbers are displayed on the otherwise unused two-digit Assignment display instead. If an encoder assignment only has one parameter page, the Assignment display remains blank.
- Shift-pushing an encoder resets its parameter to the default value, if a static default value is known.
- Turning an encoder faster moves the parameter further per detent (speed-based acceleration: about ×1.5 below 90 ms between encoder messages, ×2 below 40 ms; slow turns keep the single-step resolution).
- Every view uses the same layout: 8 parameters on the main encoders (X), the global / utility controls of the view on the extender encoders (XS). Shift + the view's activator button goes to the previous page.
- The six encoder-view buttons (Track, Send, Pan, Plug-In, EQ, Instrument) are lit by default; the view that is currently selected blinks.
- Moving a **fader** shows the fader's level (the volume parameter value — not the meter level) on the primary (top) scribble row in place of the encoder parameter (e.g. `Pan`) for 3 seconds, or until the encoder parameter changes.
- **Track** — single page: Quick Controls 1–8 of the selected track on X; Monitor, Input Gain, Phase, Low Cut Freq, Low Cut Slope, High Cut Freq and High Cut Slope on XS 1–7 (XS 8 empty). The banner labels the units `Quick Controls` (X) and `Channel` (XS).
- **Send** — `Sends 1` (send levels on X, On toggles on XS), `Sends 2` (Pre/Post on X, On toggles on XS) and `Cues` (cue send levels on X, On toggles on XS).
- **Pan** — page 1 `Pan` (pushing an encoder resets the channel's panner; `resetPanOnEncoderPush`), page 2 `Monitor` (Monitor / MIDI Thru toggle), page 3 `Volume` (channel volume; the main scribble row shows the live volume value).
- **Plug-In** — the parameter pages of the plugin in focus (Remote Control Editor) on X; XS encoders 1–3 = plugin On / Bypass / Edit. The Plug-In button steps through the insert slots of the selected track (Shift + Plug-In = previous slot, empty slots skipped); Channel ◀ ▶ page the plugin's parameter banks, and with SCRUB active the jog wheel pages them too. XS encoder 8 adjusts Cubase's UI scaling on this page.
- **EQ** — `Equalizer 1` and `Equalizer 2`: 8 EQ parameters per page on X, band On toggles on XS.
- **Instrument** — `VST Quick Controls` (the instrument plugin's parameters on X, On / Bypass / Edit on XS; skipped on tracks without an instrument plugin), then `Gate`, `Compressor`, `Tools`, `Saturator`, `Limiter` (8 parameters on X, bypass On on XS).

The table below summarizes all available encoder assignments:

<!-- prettier-ignore -->
| MCU button label | Cubase button label | Available parameter pages |
| --- | --- | --- |
| **Track** | Page Up | <ol><li>Track — Quick Controls 1–8 on X, channel input controls (Monitor / Input Gain / Phase / Low Cut Freq / Low Cut Slope / High Cut Freq / High Cut Slope) on XS 1–7</li></ol> |
| **Send** | Page Down | <ul><li>Sends 1 — send levels on X, On toggles on XS</li><li>Sends 2 — send Pre/Post on X, On toggles on XS</li><li>Cues — cue send levels on X, On toggles on XS</li></ul> |
| **Pan/Surround** | Pan | <ul><li>Pan</li><li>Monitor (Monitor / MIDI Thru)</li><li>Volume</li></ul> |
| **Plug-In** | Inserts | All Remote Control Editor parameter pages of the plugin in focus (X); On / Bypass / Edit on XS 1–3; the Plug-In button steps the insert slots |
| **EQ** | EQ | <ul><li>Equalizer 1 (8 parameters on X, band On on XS)</li><li>Equalizer 2 (8 parameters on X, band On on XS)</li></ul> |
| **Instrument** | FX Send | <ul><li>VST Quick Controls — instrument plugin parameters on X, On / Bypass / Edit on XS</li><li>Gate</li><li>Compressor</li><li>Tools</li><li>Saturator</li><li>Limiter</li></ul> (strip effects: 8 parameters on X, bypass On on XS) |

**Buttons**

- **Function buttons** — F1–F8 (layer 1) and F9–F16 (layer 2), no Shift variants:

  | Layer | Button | Function |
  | --- | --- | --- |
  | 1 | F1 | Control Room: Switch Folddown Select (cycles the downmix preset) |
  | 1 | F2 | Control Room: main channel bypass inserts (Redline Monitor toggle) |
  | 1 | F3 | Edit: Ruler Display Format (cycles the ruler notation) |
  | 1 | F4 | Edit: Snap On/Off |
  | 1 | F5 | Project: Folding Toggle Tracks |
  | 1 | F6 | Project: Folding Toggle Selected Track |
  | 1 | F7 | Automation: Show Automation |
  | 1 | F8 | *(unassigned)* |
  | 2 | F9 | Mixer: Views Channel Strip |
  | 2 | F10 | Mixer: Views EQs |
  | 2 | F11 | Mixer: Views Inserts |
  | 2 | F12 | Mixer: Views Sends |
  | 2 | F13 | Mixer: Views Quick Controls |
  | 2 | F14 | Mixer: Views Routing |
  | 2 | F15 | Mixer: Views Cue Sends |
  | 2 | F16 | Mixer: Expand Channel Strip |

  The F-button LEDs are not script-addressable (hardware), so these buttons give no LED feedback.
- The Channel Left/Right buttons navigate between encoder assignment pages instead of moving the fader bank left/right by one channel. The latter can be achieved by using the shift-button in combination with the Channel Left/Right buttons.
- Pressing "Shift + Bank Left" navigates to the first (=leftmost) mixer bank.
- Pressing "Shift" + "Rewind"/"Forward" moves the cursor to the project's start/end position.
- Pressing "Shift + Edit" closes all **plugin** windows instead of only the currently active window (I couldn't find a command to "close the currently active window").
- The "VST" and "Master" buttons are assigned to the handy MixConsole History Undo and Redo commands, respectively. In the default MCU mapping, they would activate instrument and main insert effects encoder assignments. However, these can already be reached via the "Inst" and "Plug-In" encoder assign buttons, so I decided to use the buttons differently.
- The "Sends" button is the general **TAB** switch: it runs *Show Next Tab* (Shift + Sends = *Show Previous Tab*); its LED stays lit.
- **Markers:** Prev / Next = Locate Previous / Next Marker; Shift + Prev = Insert Marker; Shift + Next = Insert Cycle Marker (the layer-2 "Add" note is unbound).
- **Jog wheel:** keeps its default Jog / Nudge / Zoom behaviour on every view. Holding **SCRUB** turns the wheel into a page roller (multi-page views: page scrolling; Plug-In page: the plugin's parameter banks) and suppresses the host Jog/Nudge/Zoom commands while it is active; the SCRUB LED mirrors the mode.
- Pressing "Shift + Display Name/Value" flips the scribble strip display rows

## Drawbacks

Known limitations:

- The "Track" encoder assignment is missing the "Input Bus" and "Output Bus" pages which are not exposed by the MIDI Remote API.
- The "Pan/Surround" encoder assignment is missing a second page for vertical panning which is not exposed by the MIDI Remote API.
- The "Send" encoder assignment doesn't include a "Bus" page because send busses are not exposed by the MIDI Remote API.
- The "Plug-In" encoder assignment doesn't display the number of the active parameter page because it is not exposed by the MIDI Remote API.
- The "Inst" encoder assignment doesn't allow loading/switching channel strip plugins because the MIDI Remote API doesn't provide options for it.
- The punch button doesn't light up when "Auto Punch In" is activated – no host value available
- The "Solo Defeat" button doesn't light up when a channel is in solo mode
- Channel visibility presets do not yet affect channel assignments since the `MixerBankZone` of the MIDI Remote API doesn't respect channel visibility presets (["`.setFollowVisibility()` is a teaser for future updates"](https://forums.steinberg.net/t/820531/2)).
- The F-button LEDs cannot be lit by the script (hardware) — the F1–F16 mappings have no LED feedback.
- The Channel Settings window tabs (Channel Strip / Equalizer) cannot be switched by any key command, so the TAB button only steps the tabs of zones that expose them.
- The LCDs are plain ASCII — inverted / highlighted text is not supported by the displays.

## Troubleshooting

Having issues with the scripts? Here are some common problems and potential solutions you should try before reporting an issue:

### Some buttons do not work as expected

You can re-map most surface elements (buttons, faders, encoders) using the MIDI Remote Mapping Assistant in Cubase.
Those mappings are stored as JSON files in a `User Settings` folder at `Documents/Steinberg/Cubase/MIDI Remote/User Settings`, next to the MIDI Remote `Driver Scripts` folder.
If some button/fader/encoder isn't working as expected – especially after an update to the script – it is always worth a try to remove the user setting files (those starting with your script's name) to make sure they don't interfere with the script's default functionality.
Afterwards, restart Cubase to reload the MIDI Remote scripts and settings.

If that still didn't help, [disabling and re-enabling](#how-to-disable-and-re-enable-a-controller-script) the controller script can solve some mapping issues as well.

### Some displays are lagging or faders are stuttering heavily when reading automation

This might be caused by another source sending MIDI data to your device, for instance Cubase's default Mackie Control remote device integration.
Make sure you have removed all Mackie Control remote devices in the studio setup window, or that you have selected "Not Connected" for their ports.

### The SMPTE/Beats button doesn't change the time format

The SMPTE/Beats button is mapped to the "Exchange Time Formats" command which switches between the primary and secondary time format.
The button has no effect when both time formats are identical, so make sure you have selected different primary and secondary time formats.

### One or multiple devices are unresponsive

Try [disabling and re-enabling](#how-to-disable-and-re-enable-a-controller-script) the controller script in the MIDI Remote Manager to make Cubase re-detect the script's MIDI ports.
If that doesn't solve it and the unresponsive device is connected via network MIDI, it might help to [configure a lower bitrate](https://github.com/bjoluc/cubase-mcu-midiremote/issues/27#issuecomment-1930624505).

### How to disable and re-enable a controller script?

![How to disable and re-enable a controller script](images/disable-enable-controller-script.gif)

## Roadmap

No open bugs - only known host/API limits (the `wontfix` rows in `docs/prox-bug-log.md`). Candidate
work, in priority order:

- DirectAccess numeric readouts (real dB values on the scribble strips)
- `canPerform()` gating for the hidden visibility-preset bindings
- Toolkit: LED-ring encoders + touch-write for the simple engine, one capability-driven engine
- Housekeeping: the CC121 script under version control; optional plug-in bank page counter

Details and build/test instructions: `HANDOFF.md` -> `NEXT STEP (immediate)`. Dated history:
`docs/session-log.md`.

