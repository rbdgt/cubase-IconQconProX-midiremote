import { EncoderMappingConfig } from "./EncoderMapper";
import { EncoderMappingDependencies, EncoderPage, EncoderPageConfig } from "./EncoderPage";
import { jogWheelState } from "../control";
import {
  LedButton,
} from "/decorators/surface-elements/LedButton";
import { ContextVariable } from "/util";

export class EncoderPageGroup {
  private static activeInstance = new ContextVariable<EncoderPageGroup | undefined>(undefined);
  /** Plain reference mirror of `activeInstance` (robust against context identity changes). */
  private static activeInstancePlain: EncoderPageGroup | undefined;

  private activeEncoderPage = new ContextVariable<EncoderPage | undefined>(undefined);
  /** Plain reference mirror of `activeEncoderPage` (robust against context identity changes). */
  private activeEncoderPageInstance: EncoderPage | undefined;

  private encoderPages: EncoderPage[] = [];
  /** Jog wheel page scrolling on multi-page views is gated by the SCRUB button. */
  private pageScrollEnabled = false;

  public readonly numberOfPages: number;
  public readonly activatorButtons: LedButton[];
  /** Whether the Channel ◀ ▶ buttons page through this group (see `EncoderMappingConfig`). */
  private readonly useChannelButtonsForPages: boolean;

  constructor(
    private dependencies: EncoderMappingDependencies,
    config: EncoderMappingConfig,
  ) {
    this.activatorButtons = dependencies.mainDevices.map(config.activatorButtonSelector);
    this.useChannelButtonsForPages =
      config.mapChannelButtonsToParameterPageNavigation ??
      dependencies.options.mapChannelButtonsToParameterPageNavigation;

    const encoderPages = this.createEncoderPages(this.splitEncoderPageConfigs(config.pages));
    this.encoderPages = encoderPages;
    this.numberOfPages = encoderPages.length;

    this.bindEncoderPagesToActivatorButtons(encoderPages);
    this.bindEncoderPagesToChannelButtons(encoderPages);

    // SCRUB button gates jog-wheel page scrolling on multi-page views. While such a view is
    // active the Jog Wheel sub page area is overridden, so the button's normal Scrub/Jog sub page
    // toggle does not fire — handle the press here instead (LED mirrors the toggle).
    for (const device of dependencies.mainDevices) {
      const scrubButton = device.controlSectionElements.buttons.scrub;
      if (!scrubButton) {
        continue;
      }
      scrubButton.addPressCallback((context) => {
        if (this.numberOfPages <= 1) {
          return;
        }
        if (EncoderPageGroup.getActiveInstance(context) !== this) {
          return;
        }
        this.pageScrollEnabled = !this.pageScrollEnabled;
        scrubButton.setLedValue(context, this.pageScrollEnabled ? 1 : 0);
        console.log(
          "[encoders] jog wheel page scrolling " + (this.pageScrollEnabled ? "enabled" : "disabled"),
        );
      });
    }

    for (const page of encoderPages) {
      page.enhanceMappingIfApplicable();
    }
  }

  /**
   * Takes an array of `EncoderPageConfig`s, splits all pages with more encoder assignments than
   * physical encoders into multiple pages and returns the resulting page config array.
   */
  private splitEncoderPageConfigs(pages: EncoderPageConfig[]) {
    const encoderPageSize = this.dependencies.channelElements.length;

    return pages.flatMap((page) => {
      const assignments = page.assignments;
      if (Array.isArray(assignments) && assignments.length > encoderPageSize) {
        const chunks = [];
        for (let i = 0; i < assignments.length / encoderPageSize; i++) {
          chunks.push(assignments.slice(i * encoderPageSize, (i + 1) * encoderPageSize));
        }
        
        // --- UPDATED LOGIC: Add a page number if it was split ---
        return chunks.map((chunk, index) => ({
          ...page,
          name: chunks.length > 1 ? `${page.name} ${index + 1}` : page.name,
          assignments: chunk,
        }));
      }

      return page;
    });
  }

  /**
   * Given a list of `EncoderPageConfig`s, this method creates `EncoderPage`s for them and returns
   * them in an array.
   */
  private createEncoderPages(pageConfigs: EncoderPageConfig[]) {
    return pageConfigs.map((pageConfig, pageIndex) => {
      return new EncoderPage(pageConfig, pageIndex, this, this.dependencies);
    });
  }

  /**
   * Activator buttons cycle through this group's encoder pages: forward on a normal press,
   * backward (previous page) when Shift is held. Skippable pages (see `EncoderPageConfig.skipWhen`)
   * are bypassed in the direction of travel, and page activation targets the sub page mode
   * (flip/shift) currently active.
   */
  private bindEncoderPagesToActivatorButtons(_encoderPages: EncoderPage[]) {
    for (const activatorButton of this.activatorButtons) {
      activatorButton.addPressCallback((context) => {
        const direction = this.dependencies.globalState.isShiftModeActive.get(context) ? -1 : 1;
        this.navigatePages(context, direction);
      });
    }
  }

  public static getActiveInstance(context: MR_ActiveDevice): EncoderPageGroup | undefined {
    return EncoderPageGroup.activeInstancePlain ?? EncoderPageGroup.activeInstance.get(context);
  }

  /** True when `encoderPage` is the currently active page of this (active) group. */
  public isActiveEncoderPage(context: MR_ActiveDevice, encoderPage: EncoderPage): boolean {
    return (
      EncoderPageGroup.getActiveInstance(context) === this &&
      this.getActiveEncoderPage(context) === encoderPage
    );
  }

  private getActiveEncoderPage(context: MR_ActiveDevice): EncoderPage | undefined {
    return this.activeEncoderPageInstance ?? this.activeEncoderPage.get(context);
  }

  private activatePageSubPage(
    context: MR_ActiveDevice,
    encoderPage: EncoderPage,
    mapping: MR_ActiveMapping,
  ) {
    const globalState = this.dependencies.globalState;
    const flip = Boolean(globalState.isFlipModeActive.get(context));
    const shift = Boolean(globalState.isShiftModeActive.get(context));
    const subPages = encoderPage.subPages;
    const subPage = flip
      ? shift
        ? subPages.flipShift
        : subPages.flip
      : shift
        ? subPages.defaultShift
        : subPages.default;
    try {
      subPage.mAction.mActivate.trigger(mapping);
    } catch (error) {
      console.log("[encoders] page activation failed: " + error);
    }
  }

  /**
   * Navigates to the next (`direction = 1`) or previous (`direction = -1`) encoder page, wrapping
   * around and skipping pages whose `skipWhen` predicate currently holds.
   */
  public navigatePages(context: MR_ActiveDevice, direction: 1 | -1) {
    const count = this.encoderPages.length;
    if (count === 0) {
      return;
    }
    const isCurrentGroup = EncoderPageGroup.getActiveInstance(context) === this;
    if (isCurrentGroup && count === 1) {
      return;
    }
    const mapping = this.dependencies.globalState.getActiveMapping(context);
    if (!mapping) {
      console.log("[encoders] page navigation: no active mapping");
      return;
    }
    const currentPage = isCurrentGroup ? this.getActiveEncoderPage(context) : undefined;
    const currentIndex = currentPage ? this.encoderPages.indexOf(currentPage) : -1;
    let index =
      currentIndex >= 0 ? (currentIndex + direction + count) % count : direction > 0 ? 0 : count - 1;
    for (let attempt = 0; attempt < count; attempt++) {
      if (!this.encoderPages[index].isSkippedNow(context)) {
        break;
      }
      index = (index + direction + count) % count;
    }
    const target = this.encoderPages[index];
    if (target === currentPage) {
      return;
    }
    this.activatePageSubPage(context, target, mapping);
  }

  /**
   * True when the jog wheel's host Jog/Nudge/Zoom commands must be suppressed for this group:
   * while the SCRUB button has page scrolling enabled on a multi-page view, or while the active
   * page is actively using the wheel itself (Plug-In page parameter-bank paging). With SCRUB off
   * the wheel keeps its default Jog/Nudge/Zoom behaviour on every view.
   */
  public shouldSuppressJogCommands(context: MR_ActiveDevice): boolean {
    if (this.pageScrollEnabled) {
      return true;
    }
    const activePage = this.getActiveEncoderPage(context);
    return Boolean(activePage && activePage.isUsingJogWheel(context));
  }

  /**
   * True when this encoder view owns the SCRUB button: multi-page views toggle the wheel page
   * scrolling and wheel-paging pages toggle their own paging, so the global Scrub/Jog mode toggle
   * must not fire in those views.
   */
  public ownsScrubButton(context: MR_ActiveDevice): boolean {
    if (this.numberOfPages > 1) {
      return true;
    }
    const activePage = this.getActiveEncoderPage(context);
    return Boolean(activePage && activePage.usesJogWheel());
  }

  /** Jog wheel rotation on a multi-page group's active page scrolls through its encoder pages. */
  public handleJogWheel(context: MR_ActiveDevice, integerDifference: number) {
    if (integerDifference === 0) {
      return;
    }
    if (EncoderPageGroup.getActiveInstance(context) !== this) {
      return;
    }
    if (!this.pageScrollEnabled) {
      // SCRUB button off: no page scrolling. The wheel keeps its default host behaviour
      // (Jog/Nudge/Zoom commands are only suppressed while scrolling is enabled).
      return;
    }
    const direction = integerDifference < 0 ? -1 : 1;
    const activePage = this.getActiveEncoderPage(context);
    if (activePage && activePage.handleWheelScroll(context, direction)) {
      // The page consumed the step (e.g. moved through its parameter-bank pages).
      return;
    }
    if (this.numberOfPages <= 1) {
      return;
    }
    this.navigatePages(context, direction);
  }

  /**
   * Maps the main devices' channel navigation buttons to navigate through encoder pages (if the
   * group has multiple pages) when Shift is held.
   */
  private bindEncoderPagesToChannelButtons(encoderPages: EncoderPage[]) {
    if (!this.useChannelButtonsForPages) {
      // This group pages its parameter banks with the Channel ◀ ▶ buttons itself (see
      // bindParameterBankPaging in track-page-configs); leave Shift+Channel to the unscoped bank
      // shift and cycle encoder pages with the activator button.
      return;
    }
    const mapChannelButtons = this.useChannelButtonsForPages;

    if (encoderPages.length > 1) {
      for (const [index, encoderPage] of encoderPages.entries()) {
        const nextEncoderPage = encoderPages.at(index + 1) ?? encoderPages[0];
        const previousEncoderPage = encoderPages.at(index - 1)!;

        for (const device of this.dependencies.mainDevices) {
          const buttons = device.controlSectionElements.buttons.navigation.channel;

          for (const subpage of mapChannelButtons
            ? [encoderPage.subPages.default, encoderPage.subPages.flip]
            : [encoderPage.subPages.defaultShift, encoderPage.subPages.flipShift]) {
            this.dependencies.page
              .makeActionBinding(
                buttons.left.mSurfaceValue,
                (mapChannelButtons
                  ? previousEncoderPage.subPages.default
                  : previousEncoderPage.subPages.defaultShift
                ).mAction.mActivate,
              )
              .setSubPage(subpage);

            this.dependencies.page
              .makeActionBinding(
                buttons.right.mSurfaceValue,
                (mapChannelButtons
                  ? nextEncoderPage.subPages.default
                  : nextEncoderPage.subPages.defaultShift
                ).mAction.mActivate,
              )
              .setSubPage(subpage);
          }

          // Light up channel navigation buttons in shift mode
          this.dependencies.globalState.isShiftModeActive.addOnChangeCallback(
            (context, isShiftModeActive) => {
              if (EncoderPageGroup.getActiveInstance(context) === this) {
                buttons.left.setLedValue(context, +isShiftModeActive);
                buttons.right.setLedValue(context, +isShiftModeActive);
              }
            },
          );
        }
      }
    }
  }

  private setActivatorButtonLeds(context: MR_ActiveDevice, value: number) {
    for (const button of this.activatorButtons) {
      button.setLedValue(context, value);
    }
  }

  /**
   * Blinks the activator button(s) of this view while it is the selected view. All encoder-view
   * buttons are lit by default (see `makeHostMapping`), so deactivating only stops the blink — the
   * LED stays on.
   */
  private setActivatorButtonBlinking(enabled: boolean) {
    for (const button of this.activatorButtons) {
      button.setBlinkAlways(enabled);
    }
  }

  /**
   * This is invoked by an {@link EncoderPage} when one of its subpages gets activated. It keeps
   * track of the currently active `EncoderPage` and `EncoderPageGroup` and runs their
   * (de)activation callbacks.
   */
  onEncoderPageSubPageActivated(context: MR_ActiveDevice, encoderPage: EncoderPage) {
    const lastActiveEncoderPageGroup = EncoderPageGroup.getActiveInstance(context);
    if (lastActiveEncoderPageGroup !== this) {
      if (lastActiveEncoderPageGroup) {
        lastActiveEncoderPageGroup.onDeactivated(context);
      }
      EncoderPageGroup.activeInstancePlain = this;
      EncoderPageGroup.activeInstance.set(context, this);
      this.onActivated(context);
    }

    const lastActiveEncoderPage = this.getActiveEncoderPage(context);
    if (lastActiveEncoderPage !== encoderPage) {
      if (lastActiveEncoderPage) {
        lastActiveEncoderPage.onDeactivated(context);
      }
      this.activeEncoderPageInstance = encoderPage;
      this.activeEncoderPage.set(context, encoderPage);
      encoderPage.onActivated(context);
    }
  }

  onActivated(context: MR_ActiveDevice) {
    // The selected view's button blinks; the other view buttons stay lit (default).
    this.setActivatorButtonLeds(context, 1);
    this.setActivatorButtonBlinking(true);
    if (this.numberOfPages > 1) {
      // Mirror the page-scroll gate on the SCRUB button LED while the view is active.
      for (const device of this.dependencies.mainDevices) {
        device.controlSectionElements.buttons.scrub?.setLedValue(
          context,
          this.pageScrollEnabled ? 1 : 0,
        );
      }
    }
  }

  /**
   * This is invoked when another `EncoderPageGroup` is activated.
   */
  onDeactivated(context: MR_ActiveDevice) {
    const activePage = this.getActiveEncoderPage(context);
    if (activePage) {
      activePage.onDeactivated(context);
    }
    this.activeEncoderPageInstance = undefined;
    this.activeEncoderPage.set(context, undefined);
    if (EncoderPageGroup.activeInstancePlain === this) {
      EncoderPageGroup.activeInstancePlain = undefined;
    }

    // The view button stays lit (all view buttons are lit by default); only the blink stops.
    this.setActivatorButtonBlinking(false);
    this.setActivatorButtonLeds(context, 1);
    // Leaving the view disables its page scrolling; re-entering starts in the default wheel mode.
    this.pageScrollEnabled = false;
    if (this.numberOfPages > 1) {
      // Restore the SCRUB button LED to the actual Scrub/Jog wheel mode.
      for (const device of this.dependencies.mainDevices) {
        device.controlSectionElements.buttons.scrub?.setLedValue(
          context,
          jogWheelState.mode === "jog" ? 1 : 0,
        );
      }
    }
  }
}
