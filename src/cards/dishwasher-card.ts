import { customElement } from "lit/decorators.js";
import type { CSSResultGroup } from "lit";

import { HonCycleCardBase, cycleCardStyles } from "../base/cycle-card-base";
import type { HonDishwasherCardConfig } from "../types";
import { ACCENTS } from "../util/card-ui";
import type { ChipSpec } from "../util/card-ui";

@customElement("hon-dishwasher-card")
export class HonDishwasherCard extends HonCycleCardBase<HonDishwasherCardConfig> {
  public static getStubConfig(): Partial<HonDishwasherCardConfig> {
    return {
      status_entity: "",
      program_entity: "",
      phase_entity: "",
      remaining_time_entity: "",
    };
  }

  protected _defaultName(): string {
    return "Dish Washer";
  }

  protected _defaultIcon(): string {
    return "mdi:dishwasher";
  }

  protected _defaultAccent(): string {
    return ACCENTS.dishwasher;
  }

  protected _extraTrackedKeys(): (keyof HonDishwasherCardConfig)[] {
    return ["salt_entity", "rinse_aid_entity"];
  }

  /** Salt and rinse-aid chips; they turn orange when the problem sensor reports a refill is needed. */
  protected _extraChips(): (ChipSpec | undefined)[] {
    const chip = (entityId: string | undefined, ok: string, low: string): ChipSpec | undefined => {
      const problemState = this._entityState(entityId);
      if (!problemState || ["unavailable", "unknown"].includes(problemState.state)) {
        return undefined;
      }
      const needsRefill = problemState.state === "on";
      return { label: needsRefill ? low : ok, tone: needsRefill ? "warn" : undefined, entity: entityId };
    };
    return [
      chip(this._config.salt_entity, "Salt OK", "Refill salt"),
      chip(this._config.rinse_aid_entity, "Rinse aid OK", "Refill rinse aid"),
    ];
  }

  static get styles(): CSSResultGroup {
    return cycleCardStyles;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hon-dishwasher-card": HonDishwasherCard;
  }
}

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "hon-dishwasher-card",
  name: "Haier hOn Dishwasher",
  description: "Status card for a Haier hOn dishwasher, with salt & rinse-aid chips.",
  preview: false,
});
