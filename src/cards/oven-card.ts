import { html, nothing } from "lit";
import { renderActions } from "../util/dialog";
import type { CSSResultGroup, TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

import { HonClimateCardBase, climateCardStyles } from "../base/climate-card-base";
import type { HonOvenCardConfig } from "../types";
import { toggleEntity } from "../util/controls";
import type { StatusPill } from "../util/card-ui";
import { ACCENTS, renderProgress, renderTiles } from "../util/card-ui";
import { formatMinutes, isNoProgram } from "../util/format";

const UNAVAILABLE = ["unavailable", "unknown", ""];

@customElement("hon-oven-card")
export class HonOvenCard extends HonClimateCardBase<HonOvenCardConfig> {
  public static getStubConfig(): Partial<HonOvenCardConfig> {
    return { zones: [{ climate_entity: "" }] };
  }

  protected _defaultName(): string {
    return "Oven";
  }

  protected _defaultIcon(): string {
    return "mdi:stove";
  }

  protected _defaultAccent(): string {
    return ACCENTS.oven;
  }

  protected _extraTrackedIds(): string[] {
    const { program_sensor_entity, remaining_time_entity, delay_time_entity, power_entity } = this._config;
    return [program_sensor_entity, remaining_time_entity, delay_time_entity, power_entity].filter(
      (id): id is string => Boolean(id),
    );
  }

  private _isOn(): boolean {
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    return Boolean(zoneState) && zoneState?.state !== "off" && !UNAVAILABLE.includes(zoneState?.state ?? "");
  }

  /** Current and target temperature of the (first) oven cavity, when both are readable. */
  private _temps(): { current: number; target: number } | undefined {
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    const current = Number(zoneState?.attributes.current_temperature);
    const target = Number(zoneState?.attributes.temperature);
    return Number.isFinite(current) && Number.isFinite(target) && target > 0 ? { current, target } : undefined;
  }

  private _preheating(): boolean {
    const temps = this._temps();
    return this._isOn() && temps !== undefined && temps.current < temps.target - 1;
  }

  /** A single cavity is shown by the heating progress block instead of a tile. */
  protected _hideZones(): boolean {
    return this._config.zones.length === 1 || !this._isOn();
  }

  protected _statusPill(): StatusPill | undefined {
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    if (!zoneState || UNAVAILABLE.includes(zoneState.state)) {
      return { label: "Unavailable", tone: "idle" };
    }
    if (!this._isOn()) {
      return { label: "Off", tone: "idle" };
    }
    return this._preheating() ? { label: "Preheating", tone: "warn" } : { label: "On", tone: "ok" };
  }

  protected _subtitle(): string {
    const programState = this._entityState(this._config.program_sensor_entity);
    if (this._isOn() && programState && !isNoProgram(programState.state)) {
      return programState.state;
    }
    return this._isOn() ? super._subtitle() : "";
  }

  /** Heating progress toward the target, then remaining time and a pending delayed start. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    const temps = this._temps();
    const unit = this.hass.config?.unit_system?.temperature ?? "°C";
    const remaining = Number(this._entityState(this._config.remaining_time_entity)?.state);
    const delay = Number(this._entityState(this._config.delay_time_entity)?.state);
    const on = this._isOn();

    return html`
      ${on && temps
        ? renderProgress({
            label: this._preheating() ? `Heating to ${temps.target} ${unit}` : `Target ${temps.target} ${unit}`,
            value: `${temps.current} ${unit}`,
            percent: (temps.current / temps.target) * 100,
            color: ACCENTS.oven,
          })
        : nothing}
      ${renderTiles(this, [
        on && Number.isFinite(remaining) && remaining > 0
          ? { label: "Remaining", value: formatMinutes(remaining), entity: this._config.remaining_time_entity }
          : undefined,
        Number.isFinite(delay) && delay > 0
          ? { label: "Starts in", value: formatMinutes(delay), entity: this._config.delay_time_entity }
          : undefined,
      ])}
    `;
  }

  protected _dialogSubtitle(): string {
    const pill = this._statusPill()?.label ?? "";
    const temps = this._temps();
    const unit = this.hass.config?.unit_system?.temperature ?? "°C";
    return this._isOn() && temps ? `${pill} · ${temps.current} / ${temps.target} ${unit}` : pill;
  }

  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    const powerEntity = this._config.power_entity;
    if (!powerEntity || !this._entityState(powerEntity)) {
      return nothing;
    }
    const running = this._entityState(powerEntity)?.state === "on";
    return renderActions([
      { label: running ? "Stop" : "Start", primary: !running, onClick: () => toggleEntity(this.hass, powerEntity) },
    ]);
  }

  static get styles(): CSSResultGroup {
    return climateCardStyles;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hon-oven-card": HonOvenCard;
  }
}

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "hon-oven-card",
  name: "Haier hOn Oven",
  description:
    "Card for a Haier hOn oven: heating progress, program, remaining time and delayed start, " +
    "with target temperature and start/stop in the settings dialog.",
  preview: false,
});
