import { css, html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

import { HonClimateCardBase, climateCardStyles } from "../base/climate-card-base";
import type { HonOvenCardConfig } from "../types";
import { toggleEntity } from "../util/controls";
import { renderProgressBar } from "../util/dialog";
import { formatMinutes, isNoProgram } from "../util/format";

const ovenStyles: CSSResultGroup = [
  climateCardStyles,
  css`
    .program-name {
      color: var(--primary-text-color);
      font-weight: 500;
    }
  `,
];

const UNAVAILABLE = ["unavailable", "unknown", ""];

@customElement("hon-oven-card")
export class HonOvenCard extends HonClimateCardBase<HonOvenCardConfig> {
  public static getStubConfig(): Partial<HonOvenCardConfig> {
    return { zones: [{ climate_entity: "" }] };
  }

  protected _defaultName(): string {
    return "Oven";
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

  /** An idle oven's 0 °C reading is noise; the header already says Off. */
  protected _hideZones(): boolean {
    return !this._isOn();
  }

  protected _renderHeaderExtra(): TemplateResult | typeof nothing {
    const remainingState = this._entityState(this._config.remaining_time_entity);
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    const current = Number(zoneState?.attributes.current_temperature);
    const target = Number(zoneState?.attributes.temperature);
    const preheating = this._isOn() && Number.isFinite(current) && Number.isFinite(target) && current < target - 1;
    const label = !zoneState || !this._isOn() ? "Off" : preheating ? "Preheating" : "On";
    const color = this._isOn() ? "var(--warning-color, #ff9800)" : "var(--disabled-text-color)";
    const minutes = Number(remainingState?.state);
    return html`
      <span class="status" style="color: ${color}">${label}</span>
      ${this._isOn() && Number.isFinite(minutes) && minutes > 0
        ? html`<span class="headline">${formatMinutes(minutes)}</span>`
        : nothing}
    `;
  }

  /** Program name, a preheat progress bar (current -> target) and a pending delayed start. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    const programState = this._entityState(this._config.program_sensor_entity);
    const delayState = this._entityState(this._config.delay_time_entity);
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    const delayMinutes = Number(delayState?.state);
    const showDelay = Number.isFinite(delayMinutes) && delayMinutes > 0;
    const current = Number(zoneState?.attributes.current_temperature);
    const target = Number(zoneState?.attributes.temperature);
    const showBar = this._isOn() && Number.isFinite(current) && Number.isFinite(target) && target > 0;
    const hasProgram = programState && !isNoProgram(programState.state);

    return html`
      ${showBar ? renderProgressBar((current / target) * 100, "var(--warning-color, #ff9800)") : nothing}
      ${hasProgram ? html`<div class="row"><span class="program-name">${programState.state}</span></div>` : nothing}
      ${showDelay
        ? html`<div class="row"><ha-icon icon="mdi:clock-start"></ha-icon><span>Starts in ${formatMinutes(delayMinutes)}</span></div>`
        : nothing}
    `;
  }

  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    const powerEntity = this._config.power_entity;
    if (!powerEntity || !this._entityState(powerEntity)) {
      return nothing;
    }
    const running = this._entityState(powerEntity)?.state === "on";
    return html`
      <div class="dialog-actions">
        <button class="dialog-btn ${running ? "" : "primary"}" @click=${() => toggleEntity(this.hass, powerEntity)}>
          ${running ? "Stop" : "Start"}
        </button>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return ovenStyles;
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
    "Card for a Haier hOn oven: target temperature stepper plus the running program, remaining time, " +
    "delayed start and a start/stop button.",
  preview: false,
});
