import { EncoderMappingConfig } from "./EncoderMapper";
import { EncoderMappingDependencies, EncoderPage, EncoderPageConfig } from "./EncoderPage";
import { LedButton } from "/decorators/surface-elements/LedButton";
import { ContextVariable } from "/util";

export class EncoderPageGroup {
  private static activeInstance = new ContextVariable<EncoderPageGroup | undefined>(undefined);

  private activeEncoderPage = new ContextVariable<EncoderPage | undefined>(undefined);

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
    this.numberOfPages = encoderPages.length;

    this.bindEncoderPagesToActivatorButtons(encoderPages);
    this.bindEncoderPagesToChannelButtons(encoderPages);

    for (const page of encoderPages) {
      page.enhanceMappingIfApplicable();
    }

    // Pages with a skip condition (e.g. VST Quick Controls on non-instrument tracks) redirect to the
    // following page in the group when the condition holds (checked from a timer callback, where
    // DirectAccess and subpage triggers are allowed).
    let skipCounter = 0;
    encoderPages.forEach((encoderPage, index) => {
      if (!encoderPage.hasSkipCondition()) {
        return;
      }
      const nextPage = encoderPages[(index + 1) % encoderPages.length];
      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        originalOnActivated(context);
        const skipId = ++skipCounter;
        this.dependencies.timerUtils.setTimeout(
          context,
          "skipPage_" + index + "_" + skipId,
          (timeoutContext) => {
            const mapping = this.dependencies.globalState.activeMapping.get(timeoutContext);
            if (!mapping) {
              return;
            }
            if (encoderPage.shouldSkipPage(timeoutContext, mapping)) {
              console.log("[encoders] page skipped (page index " + index + " -> next page)");
              nextPage.subPages.default.mAction.mActivate.trigger(mapping);
            }
          },
          0.12,
        );
      };
    });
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
   * Maps the activator buttons to cycle through encoder pages in a round-robin fashion
   */
  private bindEncoderPagesToActivatorButtons(encoderPages: EncoderPage[]) {
    for (const activatorButton of this.activatorButtons) {
      const activatorButtonValue = activatorButton.mSurfaceValue;
      this.dependencies.page.makeActionBinding(
        activatorButtonValue,
        encoderPages[0].subPages.default.mAction.mActivate,
      );

      let previousSubPages = encoderPages[0].subPages;
      for (const { subPages: currentSubPages } of encoderPages) {
        this.dependencies.page
          .makeActionBinding(activatorButtonValue, currentSubPages.default.mAction.mActivate)
          .setSubPage(previousSubPages.default);
        this.dependencies.page
          .makeActionBinding(activatorButtonValue, currentSubPages.default.mAction.mActivate)
          .setSubPage(previousSubPages.flip);

        previousSubPages = currentSubPages;
      }
    }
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
              if (EncoderPageGroup.activeInstance.get(context) === this) {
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
   * This is invoked by an {@link EncoderPage} when one of its subpages gets activated. It keeps
   * track of the currently active `EncoderPage` and `EncoderPageGroup` and runs their
   * (de)activation callbacks.
   */
  onEncoderPageSubPageActivated(context: MR_ActiveDevice, encoderPage: EncoderPage) {
    const lastActiveEncoderPageGroup = EncoderPageGroup.activeInstance.get(context);
    if (lastActiveEncoderPageGroup !== this) {
      lastActiveEncoderPageGroup?.onDeactivated(context);
      EncoderPageGroup.activeInstance.set(context, this);
      this.onActivated(context);
    }

    const lastActiveEncoderPage = this.activeEncoderPage.get(context);
    if (lastActiveEncoderPage !== encoderPage) {
      lastActiveEncoderPage?.onDeactivated(context);
      this.activeEncoderPage.set(context, encoderPage);
      encoderPage.onActivated(context);
    }
  }

  onActivated(context: MR_ActiveDevice) {
    this.setActivatorButtonLeds(context, 1);
  }

  /**
   * This is invoked when another `EncoderPageGroup` is activated.
   */
  onDeactivated(context: MR_ActiveDevice) {
    this.activeEncoderPage.get(context)?.onDeactivated(context);
    this.activeEncoderPage.set(context, undefined);

    this.setActivatorButtonLeds(context, 0);
  }
}
