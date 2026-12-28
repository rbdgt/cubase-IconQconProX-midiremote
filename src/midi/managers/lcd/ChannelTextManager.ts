// @ts-expect-error No type defs available
import abbreviate from "abbreviate";
import { EncoderParameterNameBuilder } from ".";
import { GlobalState } from "/state";
import { ContextVariable, TimerUtils } from "/util";

const enum LocalValueDisplayMode {
  Disabled,
  EncoderValue,
  PushValue,
}

/**
 * Handles the LCD display text of a single channel for the iCON QCon Pro X.
 * Optimized for ES5 and specific hardware readability.
 */
export class ChannelTextManager {
  private readonly channelWidth: number;
  private channelName = new ContextVariable("");
  private static readonly defaultParameterNameBuilder: EncoderParameterNameBuilder = (title1, title2) => title2;
  private static nextManagerId = 0;

  /**
   * Standardizes long parameter names to fit the hardware display blocks.
   */
  private formatParameterLabel(parameterName: string) {
    var labels: Record<string, string> = {
      "Pan Left-Right": "Pan",
      "Pré/Post": "PrePost"
    };
    return labels[parameterName] || parameterName;
  }

  private stripNonAsciiCharacters(input: string) {
    return input.replace(/[^\x00-\x7F]/g, "");
  }

  private centerString(input: any) {
    var safeInput = (input === undefined || input === null) ? "" : String(input);
    var trimmed = safeInput.trim();
    var word = trimmed.substring(0, this.channelWidth);
    var totalPadding = this.channelWidth - word.length;
    var leadingSpacesCount = Math.floor(totalPadding / 2);
    var trailingSpacesCount = totalPadding - leadingSpacesCount;

    var result = "";
    for (var i = 0; i < leadingSpacesCount; i++) result += " ";
    result += word;
    for (var i = 0; i < trailingSpacesCount; i++) result += " ";

    return result;
  }

  private abbreviateString(input: string) {
    if (input.length <= this.channelWidth) {
      return input;
    }
    return abbreviate(input, { length: this.channelWidth });
  }

  private uniqueManagerId = ChannelTextManager.nextManagerId++;
  private timeoutId = "updateDisplay" + this.uniqueManagerId;
  private faderValueTimeoutId = "faderValueDisplay" + this.uniqueManagerId;
  /**
   * True while the fader's level (its parameter display value, e.g. "-3.2 dB") is shown on the
   * primary (top) name/value row, temporarily replacing the encoder parameter (e.g. "Pan").
   */
  private faderValueTransientActive = new ContextVariable(false);
  private parameterName = new ContextVariable("");
  private parameterNameBuilder = ChannelTextManager.defaultParameterNameBuilder;
  private parameterValue = new ContextVariable("");
  private lastParameterValueChangeTime = 0;
  private lastParameterChangeTime = 0;
  private pushParameterValue = new ContextVariable("");
  private pushParameterValueRaw = new ContextVariable("");
  private pushParameterValuePrefix = "";
  private localValueDisplayMode = new ContextVariable(LocalValueDisplayMode.Disabled);
  private meterPeakLevel = new ContextVariable("");
  private faderParameterValue = new ContextVariable("");
  private mainRowShowsFaderValue = new ContextVariable(false);
  private faderParameterName = new ContextVariable("");
  private parameterValueDisplaySuppressed = new ContextVariable(false);
  private displayHidden = new ContextVariable(false);
  private isFaderTouched = new ContextVariable(false);
  private isFaderParameterDisplayed = new ContextVariable(false);
  public isParameterChannelRelated = true;

  constructor(
    private globalState: GlobalState,
    private timerUtils: TimerUtils,
    private sendText: (context: MR_ActiveDevice, row: number, text: string) => void,
    channelWidth: number = 5,
    private hasSecondaryScribbleStrips = false,
  ) {
    this.channelWidth = channelWidth;

    globalState.isValueDisplayModeActive.addOnChangeCallback(this.updateNameValueDisplay.bind(this));
    globalState.areDisplayRowsFlipped.addOnChangeCallback(this.updateNameValueDisplay.bind(this));
    globalState.areDisplayRowsFlipped.addOnChangeCallback(this.updateTrackTitleDisplay.bind(this));
    globalState.selectedTrackName.addOnChangeCallback(this.onSelectedTrackChange.bind(this));

    if (this.hasSecondaryScribbleStrips) {
      globalState.isShiftModeActive.addOnChangeCallback(this.updateIsFaderParameterDisplayed.bind(this));
    }
  }

  public refresh(context: MR_ActiveDevice) {
    this.updateNameValueDisplay(context); 
    this.updateSecondaryTrackTitleDisplay(context); 
    this.updateSupplementaryInfo(context); 
  }

  public forceMeterPeakUpdate(context: MR_ActiveDevice, value: string) {
    this.meterPeakLevel.set(context, value); 
    if (!this.isFaderParameterDisplayed.get(context)) { 
        this.updateSupplementaryInfo(context); 
    }
}

  private enableLocalValueDisplayMode(
    context: MR_ActiveDevice,
    mode: LocalValueDisplayMode.EncoderValue | LocalValueDisplayMode.PushValue,
  ) {
    this.localValueDisplayMode.set(context, mode);
    this.updateNameValueDisplay(context);

    this.timerUtils.setTimeout(context, this.timeoutId, this.disableLocalValueDisplayMode.bind(this), 1);
  }

  private disableLocalValueDisplayMode(context: MR_ActiveDevice) {
    if (this.localValueDisplayMode.get(context) !== LocalValueDisplayMode.Disabled) {
      this.localValueDisplayMode.set(context, LocalValueDisplayMode.Disabled);
      this.timerUtils.clearTimeout(this.timeoutId);
      this.updateNameValueDisplay(context);
    }
  }

  /**
   * When enabled, the primary name/value row shows the fader (volume) display value instead of
   * the encoder parameter name. Used by the PAN group's volume view to show live volume values.
   */
  public setMainRowShowsFaderValue(context: MR_ActiveDevice, enabled: boolean) {
    this.mainRowShowsFaderValue.set(context, enabled);
    this.updateNameValueDisplay(context);
  }

  private updateNameValueDisplay(context: MR_ActiveDevice) {
    var row = +this.globalState.areDisplayRowsFlipped.get(context);
    var localMode = this.localValueDisplayMode.get(context);
    var faderValue = this.faderParameterValue.get(context).trim();

    var text: string;
    if (this.faderValueTransientActive.get(context) && faderValue !== "") {
      // Fader level transient (while/after moving a fader): show the level on the primary row
      // in place of the encoder parameter (e.g. "Pan").
      text = this.centerString(this.abbreviateString(faderValue));
    } else if (localMode === LocalValueDisplayMode.PushValue) {
      text = this.pushParameterValue.get(context);
    } else if (
      localMode === LocalValueDisplayMode.EncoderValue ||
      this.globalState.isValueDisplayModeActive.get(context)
    ) {
      text = this.parameterValue.get(context);
    } else if (this.mainRowShowsFaderValue.get(context)) {
      text = this.centerString(
        this.abbreviateString(this.faderParameterValue.get(context) || this.parameterName.get(context)),
      );
    } else {
      text = this.parameterName.get(context);
    }

    this.sendText(context, row, text);
  }

  /**
   * Shows the fader's parameter display value (its level, e.g. "-3.2 dB") on the primary (top)
   * name/value row in place of the encoder parameter (e.g. "Pan"). Reverts after 3 seconds; the
   * timer restarts on every fader value change. Cleared early when the encoder parameter value
   * changes (turning Pan) or the page changes. Only called while the fader is touched.
   */
  private showFaderValueTransient(context: MR_ActiveDevice) {
    this.disableLocalValueDisplayMode(context);
    this.faderValueTransientActive.set(context, true);
    this.updateNameValueDisplay(context);
    this.timerUtils.setTimeout(
      context,
      this.faderValueTimeoutId,
      this.hideFaderValueTransient.bind(this),
      3,
    );
  }

  private hideFaderValueTransient(context: MR_ActiveDevice) {
    if (this.faderValueTransientActive.get(context)) {
      this.faderValueTransientActive.set(context, false);
      this.timerUtils.clearTimeout(this.faderValueTimeoutId);
      this.updateNameValueDisplay(context);
    }
  }

  /** Silently clears the fader level transient (no display update); true if it was active. */
  private clearFaderValueTransient(context: MR_ActiveDevice): boolean {
    if (!this.faderValueTransientActive.get(context)) {
      return false;
    }
    this.faderValueTransientActive.set(context, false);
    this.timerUtils.clearTimeout(this.faderValueTimeoutId);
    return true;
  }

  public updateTrackTitleDisplay(context: MR_ActiveDevice) {
    var row = 1 - +this.globalState.areDisplayRowsFlipped.get(context);

    if (this.isParameterChannelRelated) {
      this.sendText(context, row, this.channelName.get(context));
    }

    this.updateSecondaryTrackTitleDisplay(context);
  }

  private updateSecondaryTrackTitleDisplay(context: MR_ActiveDevice) {
    if (this.hasSecondaryScribbleStrips) {
      this.sendText(
        context,
        2,
        this.centerString(
          this.isFaderParameterDisplayed.get(context)
            ? this.faderParameterName.get(context)
            : this.channelName.get(context),
        ),
      );
    }
  }

  private updateIsFaderParameterDisplayed(context: MR_ActiveDevice) {
    var newValue = this.isFaderTouched.get(context) && !this.globalState.isShiftModeActive.get(context);
    if (newValue !== this.isFaderParameterDisplayed.get(context)) {
      this.isFaderParameterDisplayed.set(context, newValue);
      this.updateSecondaryTrackTitleDisplay(context);
      this.updateSupplementaryInfo(context);
    }
  }

  private updateSupplementaryInfo(context: MR_ActiveDevice) {
    if (this.hasSecondaryScribbleStrips) {
      var textToShow = this.isFaderParameterDisplayed.get(context)
        ? this.faderParameterValue.get(context)
        : this.meterPeakLevel.get(context);

      this.sendText(context, 3, this.centerString(textToShow));
    }
  }

  /**
   * Suppresses value popups (host display value changes) for this channel while enabled, so the
   * parameter name stays in the scribble strip. Used by the Plug-In page's UI scaling encoder, whose
   * host value is an unassigned dummy whose value text is meaningless.
   */
  public setParameterValueDisplaySuppressed(context: MR_ActiveDevice, suppressed: boolean) {
    this.parameterValueDisplaySuppressed.set(context, suppressed);
    if (suppressed) {
      this.localValueDisplayMode.set(context, LocalValueDisplayMode.Disabled);
      this.updateNameValueDisplay(context);
    }
  }

  /**
   * Hides the parameter name/value of this channel (shows blanks) and ignores parameter title/value
   * updates while enabled. Used by the Quick Controls page to mask quick-control slots that are
   * unassigned or not automatable (DirectAccess filter). Channel name/meter are not affected.
   */
  public setDisplayHidden(context: MR_ActiveDevice, hidden: boolean) {
    this.displayHidden.set(context, hidden);
    if (hidden) {
      this.parameterName.set(context, "       ");
      this.parameterValue.set(context, "       ");
      this.localValueDisplayMode.set(context, LocalValueDisplayMode.Disabled);
    }
    this.updateNameValueDisplay(context);
  }

  setParameterNameBuilder(builder?: EncoderParameterNameBuilder) {
    this.parameterNameBuilder = builder ?? ChannelTextManager.defaultParameterNameBuilder;
  }

  setPushParameterValuePrefix(prefix: string = "") {
    this.pushParameterValuePrefix = prefix;
  }

  onParameterTitleChange(context: MR_ActiveDevice, title1: string, title2: string) {
    if (this.displayHidden.get(context)) {
      return;
    }
    // A page/parameter title change (view switch) ends the fader level transient.
    this.clearFaderValueTransient(context);
    this.localValueDisplayMode.set(context, LocalValueDisplayMode.Disabled);
    this.parameterName.set(
      context,
      this.centerString(
        this.abbreviateString(
          this.stripNonAsciiCharacters(
            this.parameterNameBuilder(title1, this.formatParameterLabel(title2))
          )
        )
      )
    );
    this.updateNameValueDisplay(context);
  }

  onParameterDisplayValueChange(context: MR_ActiveDevice, value: string) {
    if (this.displayHidden.get(context) || this.parameterValueDisplaySuppressed.get(context)) {
      return;
    }
    var now = performance.now();
    this.lastParameterValueChangeTime = now;
    this.parameterValue.set(context, this.centerString(this.abbreviateString(this.stripNonAsciiCharacters(value))));

    // An encoder parameter value change (e.g. turning Pan) ends the fader level transient.
    var transientCleared = this.clearFaderValueTransient(context);

    if (this.globalState.isValueDisplayModeActive.get(context)) {
      this.updateNameValueDisplay(context);
    } else if (now > this.lastParameterChangeTime + 100) {
      this.enableLocalValueDisplayMode(context, LocalValueDisplayMode.EncoderValue);
    } else if (transientCleared) {
      this.updateNameValueDisplay(context);
    }
  }

  onPushParameterDisplayValueChange(context: MR_ActiveDevice, value: string) {
    var lastValue = this.pushParameterValueRaw.get(context);
    this.pushParameterValueRaw.set(context, value);
    var now = performance.now();

    if (value !== "" && lastValue !== "" && now > this.lastParameterValueChangeTime + 100 && now > this.lastParameterChangeTime + 100) {
      this.pushParameterValue.set(
        context,
        this.centerString(this.abbreviateString(this.pushParameterValuePrefix + this.stripNonAsciiCharacters(value))),
      );
      this.clearFaderValueTransient(context);
      this.enableLocalValueDisplayMode(context, LocalValueDisplayMode.PushValue);
    }
  }

  onChannelNameChange(context: MR_ActiveDevice, name: string) {
    if (this.isParameterChannelRelated) {
      this.onParameterChange(context);
    }

    var processedName = (name === "" || name == null) ? "       " : name;
    if (this.channelName.get(context) === processedName) return;

    this.channelName.set(context, this.abbreviateString(this.stripNonAsciiCharacters(processedName)));
    this.updateTrackTitleDisplay(context);
  }

  onSelectedTrackChange(context: MR_ActiveDevice) {
    if (!this.isParameterChannelRelated) {
      this.onParameterChange(context);
    }
  }

  onParameterChange(context: MR_ActiveDevice) {
    this.lastParameterChangeTime = performance.now();
    this.disableLocalValueDisplayMode(context);
  }

  onMeterPeakLevelChange(context: MR_ActiveDevice, level: string) {
    this.meterPeakLevel.set(context, level);
    if (!this.isFaderParameterDisplayed.get(context)) {
      this.updateSupplementaryInfo(context);
    }
  }

  onFaderParameterValueChange(context: MR_ActiveDevice, value: string) {
    this.faderParameterValue.set(context, this.stripNonAsciiCharacters(value));
    if (this.isFaderParameterDisplayed.get(context)) {
      this.updateSupplementaryInfo(context);
    }
    if (this.mainRowShowsFaderValue.get(context)) {
      this.updateNameValueDisplay(context);
    }
    // Moving this fader (touch active) shows its level on the primary (top) row in place of the
    // encoder parameter for 3 s; the timer restarts on every value change.
    if (this.isFaderTouched.get(context)) {
      this.showFaderValueTransient(context);
    }
  }

  onFaderParameterNameChange(context: MR_ActiveDevice, name: string) {
    var cleanName = this.stripNonAsciiCharacters(this.formatParameterLabel(name));
    var lowerName = cleanName.toLowerCase();

    // Use "Vol" as a standard fallback for volume parameters 
    var shortName = "Vol";
    if (name !== "" && lowerName.indexOf("volume") === -1 && lowerName.indexOf("stereo") === -1) {
      shortName = cleanName.substring(0, 3);
    }

    this.faderParameterName.set(context, shortName);

    if (this.isFaderParameterDisplayed.get(context)) {
      this.updateSecondaryTrackTitleDisplay(context);
    }
  }

  onFaderTouchedChange(context: MR_ActiveDevice, isFaderTouched: boolean) {
    this.isFaderTouched.set(context, isFaderTouched);
    this.updateIsFaderParameterDisplayed(context);
  }
}