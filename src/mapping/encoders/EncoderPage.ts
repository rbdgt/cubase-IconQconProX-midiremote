import { EncoderPageGroup } from "./EncoderPageGroup";
import { EncoderDisplayMode, LedPushEncoder } from "/decorators/surface-elements/LedPushEncoder";
import { ChannelSurfaceElements, ControlSectionButtons } from "/device-configs";
import { Device, MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { SegmentDisplayManager } from "/midi/managers/SegmentDisplayManager";
import { EncoderParameterNameBuilder } from "/midi/managers/lcd";
import { ChannelTextManager } from "/midi/managers/lcd/ChannelTextManager";
import { GlobalState } from "/state";
import { ContextVariable, TimerUtils } from "/util";

export interface EncoderAssignmentConfig {
  encoderParameter?: MR_HostValue;

  /**
   * An optional function to customize the name displayed for the encoder's parameter based on its
   * `onTitleChange` parameters (`title1` and `title2`). The result of this function is abbreviated
   * if necessary and centered if applicable.
   */
  encoderParameterNameBuilder?: EncoderParameterNameBuilder;

  displayMode: EncoderDisplayMode;

  pushToggleParameter?: MR_HostValue;

  /**
   * An optional string to be displayed in front of push toggle parameter values to make them
   * distinguishable from encoder parameter values.
   */
  pushToggleParameterPrefix?: string;

  /**
   * A function that will be invoked when the encoder is pushed instead of toggling
   * `pushToggleValue`.
   */
  onPush?: (context: MR_ActiveDevice, encoder: LedPushEncoder) => void;

  /**
   * If specified, shift-pushing the encoder will set the encoder value to the provided number.
   */
  encoderParameterDefault?: number;

  /**
   * A function that will be invoked when the encoder is shift-pushed.
   */
  onShiftPush?: (context: MR_ActiveDevice, encoder: LedPushEncoder) => void;
}

export type EncoderAssignmentConfigs =
  | EncoderAssignmentConfig[]
  | ((channel: MR_MixerBankChannel, channelIndex: number) => EncoderAssignmentConfig);

/**
 * An encoder page specifies host mappings ("encoder assignments") for an arbitrary number of
 * encoders.
 */
export interface EncoderPageConfig {
  name: string;
  assignments: EncoderAssignmentConfigs;
  areAssignmentsChannelRelated: boolean;

  /**
   * An optional function to add additional host mappings for the encoder page. It receives the
   * created {@link EncoderPage}, its {@link EncoderPageGroup}, and an
   * {@link EncoderMappingDependencies} object.
   */
  enhanceMapping?: (
    page: EncoderPage,
    pageGroup: EncoderPageGroup,
    mappingDependencies: EncoderMappingDependencies,
  ) => void;

  /** If true, the banner will dynamically follow the plugin's actual name. */
  useDynamicPageName?: boolean;

  /**
   * Encoder index whose value title drives the dynamic page name (default 0). Track-focused pages
   * in the `"main"` layout put their parameters on the main unit encoders, so the plugin title
   * comes from there instead of encoder 0 (XS).
   */
  dynamicPageNameSourceIndex?: number;

  /**
   * Optional right-aligned banner labels on the top screen top row per unit (defaults to the page
   * name). Used by views that show different content on the two units (e.g. Track view: Quick
   * Controls on XS, Channel on X).
   */
  topRowRightText?: { main?: string; extender?: string };

  /**
   * Synchronous skip predicate used by page navigation (activator button / jog wheel) to avoid
   * activating pages that would immediately redirect elsewhere (e.g. VST Quick Controls on a track
   * without an instrument plugin). Must NOT call DirectAccess — use cached probe results only.
   */
  skipWhen?: (context: MR_ActiveDevice) => boolean;

  /**
   * True when this page uses the jog wheel for its own purposes (e.g. the Plug-In page's
   * parameter-bank paging). While such a page is active, the Jog Wheel's host Jog/Nudge/Zoom
   * commands are suppressed and the SCRUB button is handled by the page.
   */
  usesJogWheel?: boolean;

  /**
   * Optional state predicate for pages using the jog wheel: while it returns true, the wheel is
   * actively paging and the host Jog/Nudge/Zoom commands are suppressed (Plug-In page: true while
   * its Scrub paging mode is enabled).
   */
  jogWheelActive?: (context: MR_ActiveDevice) => boolean;

  /**
   * Optional jog-wheel page scroll handler. Called before the page group switches to an adjacent
   * encoder page; return true when the page consumed the step itself (e.g. moved to its next
   * parameter-bank page).
   */
  wheelScroll?: (context: MR_ActiveDevice, direction: 1 | -1) => boolean;
}

interface SubPages {
  default: MR_SubPage;
  defaultShift: MR_SubPage;
  flip: MR_SubPage;
  flipShift: MR_SubPage;
}

export interface EncoderMappingDependencies {
  page: MR_FactoryMappingPage;
  encoderSubPageArea: MR_SubPageArea;

  mainDevices: MainDevice[];

  /** All devices in configured order (extender units first when configured that way) */
  devices: Device[];

  /** An array containing the control buttons of each main device */
  deviceButtons: ControlSectionButtons[];

  channelElements: ChannelSurfaceElements[];
  mixerBankChannels: MR_MixerBankChannel[];
  channelTextManagers: ChannelTextManager[];
  segmentDisplayManager: SegmentDisplayManager;
  globalState: GlobalState;
  options: McuSurfaceOptions;
  timerUtils: TimerUtils;
}

export class EncoderPage {
  private readonly assignments: EncoderAssignmentConfig[];
  private lastSubPageActivationTime = 0;

  public readonly subPages: SubPages;
  public readonly isActive = new ContextVariable(false);

  constructor(
    private readonly config: EncoderPageConfig,
    private readonly index: number,
    private readonly encoderPageGroup: EncoderPageGroup,
    private dependencies: EncoderMappingDependencies,
  ) {
    this.assignments = this.processAssignments(config.assignments);
    this.subPages = this.createSubPages();
    this.bindSubPages();

    // --- NEW LOGIC: Hook up dynamic page naming (e.g., for Plugins) ---
    const nameSourceIndex = this.config.dynamicPageNameSourceIndex ?? 0;
    const firstEncoder =
      (this.dependencies.channelElements[nameSourceIndex] ?? this.dependencies.channelElements[0])
        .encoder;
    firstEncoder.mOnEncoderValueTitleChange.addCallback((context, title1, title2) => {
      if (
        this.isActive.get(context) &&
        this.config.useDynamicPageName &&
        this.encoderPageGroup.isActiveEncoderPage(context, this)
      ) {
        // If Cubase provides a plugin name, use it. Otherwise, fall back to "Plugin"
        const rawName = (title1 && title1.trim() !== "") ? title1 : this.config.name;
        const dynamicName = rawName.replace(/[^\x00-\x7F]/g, ""); // Strip non-ASCII characters to keep the LCD happy
        
        this.dependencies.globalState.activeEncoderPageName.set(context, dynamicName);
      }
    });
  }

  private processAssignments(
    assignmentConfigs: EncoderAssignmentConfigs,
  ): EncoderAssignmentConfig[] {
    const assignments =
      typeof assignmentConfigs === "function"
        ? this.dependencies.mixerBankChannels.map((channel, channelIndex) =>
            assignmentConfigs(channel, channelIndex),
          )
        : assignmentConfigs;

    for (const assignment of assignments) {
      if (assignment.onPush) {
        assignment.pushToggleParameter = undefined;
      }
    }

    return assignments;
  }

  private createSubPages(): SubPages {
    const subPageArea = this.dependencies.encoderSubPageArea;
    const subPageName = `${this.config.name} ${this.index + 1}`;

    const subPages: SubPages = {
      default: subPageArea.makeSubPage(subPageName),
      defaultShift: subPageArea.makeSubPage(`${subPageName} Shift`),
      flip: subPageArea.makeSubPage(`${subPageName} Flip`),
      flipShift: subPageArea.makeSubPage(`${subPageName} Flip Shift`),
    };

    subPages.default.mOnActivate = this.onSubPageActivated.bind(this, false, false);
    subPages.defaultShift.mOnActivate = this.onSubPageActivated.bind(this, false, true);
    subPages.flip.mOnActivate = this.onSubPageActivated.bind(this, true, false);
    subPages.flipShift.mOnActivate = this.onSubPageActivated.bind(this, true, true);

    return subPages;
  }

  private makeMultiSubPageValueBinding(
    surfaceValue: MR_SurfaceValue,
    hostValue: MR_HostValue,
    subPages: MR_SubPage[],
    enhancer?: (binding: MR_ValueBinding) => void,
  ): MR_ValueBinding[] {
    const bindings = subPages.map((subPage) =>
      this.dependencies.page.makeValueBinding(surfaceValue, hostValue).setSubPage(subPage),
    );
    if (enhancer) {
      bindings.map(enhancer);
    }
    return bindings;
  }

  private bindSubPages() {
    for (const { flip: flipButton } of this.dependencies.deviceButtons) {
      this.dependencies.page
        .makeActionBinding(flipButton.mSurfaceValue, this.subPages.flip.mAction.mActivate)
        .setSubPage(this.subPages.default);
      this.dependencies.page
        .makeActionBinding(flipButton.mSurfaceValue, this.subPages.default.mAction.mActivate)
        .setSubPage(this.subPages.flip);
    }

    this.dependencies.globalState.isShiftModeActive.addOnChangeCallback(
      (context, isShiftModeActive, mapping) => {
        if (this.isActive.get(context)) {
          const isFlipModeActive = this.dependencies.globalState.isFlipModeActive.get(context);

          const nextSubPage = [
            // Flip mode inactive
            [
              this.subPages.default, // Shift mode inactive
              this.subPages.defaultShift, // Shift mode active
            ],
            // Flip mode active
            [
              this.subPages.flip, // Shift mode inactive
              this.subPages.flipShift, // Shift mode active
            ],
          ][+isFlipModeActive][+isShiftModeActive];

          nextSubPage.mAction.mActivate.trigger(mapping);
        }
      },
    );

    for (const [channelIndex, { encoder, fader }] of this.dependencies.channelElements.entries()) {
      const mSelected = this.dependencies.mixerBankChannels[channelIndex].mValue.mSelected;

      const {
        encoderParameter: encoderValue = this.dependencies.page.mCustom.makeHostValueVariable(
          "unassignedEncoderValue",
        ),
        pushToggleParameter: pushToggleValue = this.dependencies.page.mCustom.makeHostValueVariable(
          "unassignedEncoderPushValue",
        ),
        onPush: pushAction,
        encoderParameterDefault: encoderValueDefault,
        onShiftPush: shiftPushAction,
      } = this.assignments[channelIndex] ?? {};

      // Default bindings
      this.makeMultiSubPageValueBinding(encoder.mEncoderValue, encoderValue, [
        this.subPages.default,
        this.subPages.defaultShift,
      ]);

      if (this.dependencies.options.enableAutoSelect) {
        this.makeMultiSubPageValueBinding(
          fader.mTouchedValue,
          mSelected,
          [this.subPages.default, this.subPages.defaultShift],
          (binding) => binding.filterByValue(1),
        );
      }

      this.makeMultiSubPageValueBinding(
        encoder.mPushValue,
        pushToggleValue,
        [this.subPages.default, this.subPages.flip],
        (binding) => {
          if (pushAction) {
            binding.mOnValueChange = (context, _mapping, value) => {
              // Ignore value changes that were caused by switching sub pages. The idea is that
              // those value changes always occur a short time after a sub page was activated. 250ms
              // should do.
              if (this.lastSubPageActivationTime < performance.now() - 250 && value) {
                pushAction(context, encoder);
              }
            };
          } else {
            binding.setTypeToggle();
          }
        },
      );

      // Flip bindings
      this.makeMultiSubPageValueBinding(fader.mSurfaceValue, encoderValue, [
        this.subPages.flip,
        this.subPages.flipShift,
      ]);
      if (this.dependencies.options.enableAutoSelect) {
        this.makeMultiSubPageValueBinding(
          fader.mTouchedValue,
          mSelected,
          [this.subPages.flip, this.subPages.flipShift],
          (binding) => {
            // Don't select mixer channels on touch when a fader's value does not belong to its
            // mixer channel
            binding.filterByValue(+this.config.areAssignmentsChannelRelated);
          },
        );
      }

      // Shift bindings
      this.makeMultiSubPageValueBinding(
        encoder.mPushValue,
        this.dependencies.page.mCustom.makeHostValueVariable("defaultShiftEncoderPushValue"),
        [this.subPages.defaultShift, this.subPages.flipShift],
        (binding) => {
          if (shiftPushAction || typeof encoderValueDefault !== "undefined") {
            binding.mOnValueChange = (context, _mapping, value) => {
              if (value) {
                if (typeof encoderValueDefault !== "undefined") {
                  encoder.mEncoderValue.setProcessValue(context, encoderValueDefault);
                }
                if (shiftPushAction) {
                  shiftPushAction(context, encoder);
                }
              }
            };
          }
        },
      );
    }
  }

  /** True when this page should be bypassed by page navigation right now (cached, synchronous). */
  public isSkippedNow(context: MR_ActiveDevice): boolean {
    if (!this.config.skipWhen) {
      return false;
    }
    try {
      return Boolean(this.config.skipWhen(context));
    } catch (error) {
      return false;
    }
  }

  /** True when this page uses the jog wheel for its own paging. */
  public usesJogWheel(): boolean {
    return Boolean(this.config.usesJogWheel);
  }

  /** True while this page is actively paging with the jog wheel (host Jog/Nudge/Zoom suppressed). */
  public isUsingJogWheel(context: MR_ActiveDevice): boolean {
    if (!this.config.jogWheelActive) {
      return false;
    }
    try {
      return Boolean(this.config.jogWheelActive(context));
    } catch (error) {
      return false;
    }
  }

  /** Lets the page consume a jog-wheel page scroll step (e.g. its parameter-bank pages). */
  public handleWheelScroll(context: MR_ActiveDevice, direction: 1 | -1): boolean {
    if (!this.config.wheelScroll) {
      return false;
    }
    try {
      return Boolean(this.config.wheelScroll(context, direction));
    } catch (error) {
      console.log("[encoders] wheel scroll handler failed: " + error);
      return false;
    }
  }

  public enhanceMappingIfApplicable() {
    if (this.config.enhanceMapping) {
      this.config.enhanceMapping(this, this.encoderPageGroup, this.dependencies);
    }
  }

  public onActivated(context: MR_ActiveDevice) {
    this.isActive.set(context, true);
    this.dependencies.globalState.bannerRightTextMain.set(
      context,
      this.config.topRowRightText?.main ?? "",
    );
    this.dependencies.globalState.bannerRightTextExtender.set(
      context,
      this.config.topRowRightText?.extender ?? "",
    );

    const numberOfPages = this.encoderPageGroup.numberOfPages;
    const assignment =
      numberOfPages === 1
        ? "  "
        : numberOfPages < 10
          ? `${this.index + 1}.${numberOfPages}`
          : (this.index + 1).toString().padStart(2, " ");

    this.dependencies.segmentDisplayManager.setAssignment(context, assignment);

    for (const [encoderIndex, { encoder }] of this.dependencies.channelElements.entries()) {
      const assignment = this.assignments[encoderIndex] as EncoderAssignmentConfig | undefined;
      encoder.displayMode.set(context, assignment?.displayMode ?? EncoderDisplayMode.SingleDot);

      const channelTextManager = this.dependencies.channelTextManagers[encoderIndex];
      channelTextManager.setParameterNameBuilder(assignment?.encoderParameterNameBuilder);
      channelTextManager.setPushParameterValuePrefix(assignment?.pushToggleParameterPrefix);
      channelTextManager.isParameterChannelRelated = this.config.areAssignmentsChannelRelated;

     // Update the channel text
      channelTextManager.updateTrackTitleDisplay(context);
      channelTextManager.refresh(context);
    }

    // --- NEW LOGIC: Tell the global state the name of the new page (e.g. "EQ") ---
    this.dependencies.globalState.activeEncoderPageName.set(context, this.config.name);
    this.dependencies.globalState.isValueDisplayModeActive.set(context, false);
  }

  public onDeactivated(context: MR_ActiveDevice) {
    this.isActive.set(context, false);
    this.dependencies.globalState.bannerRightTextMain.set(context, "");
    this.dependencies.globalState.bannerRightTextExtender.set(context, "");
  }

  private onSubPageActivated(flip: boolean, shift: boolean, context: MR_ActiveDevice) {
    this.lastSubPageActivationTime = performance.now();

    this.encoderPageGroup.onEncoderPageSubPageActivated(context, this);

    if (this.dependencies.globalState.isFlipModeActive.get(context) !== flip) {
      this.dependencies.globalState.isFlipModeActive.set(context, flip);
    }

    if (shift) {
      // On shift sub pages, all encoder push values are bound to "undefined host values" and thus
      // keep whatever state they had in the previous binding, hence resetting them here to reliably
      // detect pushes via `mOnProcessValueChange`:
      for (const { encoder } of this.dependencies.channelElements) {
        encoder.mPushValue.setProcessValue(context, 0);
      }
    } else {
      // If some encoder push values are bound to "undefined host values", reset them too:
      for (const [channelIndex, { encoder }] of this.dependencies.channelElements.entries()) {
        if (
          channelIndex < this.assignments.length &&
          !this.assignments[channelIndex].pushToggleParameter
        ) {
          encoder.mPushValue.setProcessValue(context, 0);
        }
      }
    }
  }
}
