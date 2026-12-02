import { css, html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

import { HonSensorCardBase, sensorCardStyles } from "../base/sensor-card-base";
import type { HonHobCardConfig, HonHobZoneConfig } from "../types";
import { renderStepper } from "../util/dialog";
import { formatMinutes, isNoProgram } from "../util/format";

/** Error sensor values that mean "nothing wrong", so no error row is rendered. */
const NO_ERROR_STATES = ["ok", "none", "no_error", "0", "unknown", "unavailable"];

/** Power-sensor values that mean the zone isn't cooking. */
const OFF_POWER_STATES = ["0", "off", "unknown", "unavailable", ""];

const hobStyles: CSSResultGroup = [
  sensorCardStyles,
  css`
    .zones {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
      gap: 6px;
    }
    .zone {
      display: flex;
      flex-direction: column;
      padding: 6px 10px;
      border-radius: 10px;
      background: var(--secondary-background-color);
    }
    .zone.idle {
      opacity: 0.55;
    }
    .zone-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 0.75em;
      color: var(--secondary-text-color);
    }
    .zone-flags {
      display: flex;
      gap: 2px;
    }
    .zone-flags ha-icon {
      --mdc-icon-size: 14px;
    }
    .zone-flags .hot {
      color: var(--warning-color, #ff9800);
    }
    .zone-flags .no-pan {
      color: var(--disabled-text-color);
    }
    .zone-power {
      font-size: 1.1em;
      font-weight: 600;
      color: var(--primary-text-color);
    }
    .zone-detail {
      font-size: 0.75em;
      color: var(--secondary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .warnings {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      font-size: 0.85em;
      color: var(--warning-color, #ff9800);
    }
    .warning {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .warning.error {
      color: var(--error-color);
    }
    .warning ha-icon {
      --mdc-icon-size: 16px;
    }
  `,
];

@customElement("hon-hob-card")
export class HonHobCard extends HonSensorCardBase<HonHobCardConfig> {
  public static getStubConfig(): Partial<HonHobCardConfig> {
    return { zones: [{}] };
  }

  /**
   * Unlike the other sensor cards, a hob can be described purely by its zones,
   * so `tiles` is only required when there are none.
   */
  public setConfig(config: HonHobCardConfig): void {
    const hasZones = (config.zones?.length ?? 0) > 0;
    const hasTiles = (config.tiles?.length ?? 0) > 0;
    if (!hasZones && !hasTiles) {
      throw new Error('"zones" or "tiles" must list at least one entry');
    }
    this._config = { ...config, tiles: config.tiles ?? [] };
  }

  public getCardSize(): number {
    return 2;
  }

  protected _defaultName(): string {
    return "Induction Hob";
  }

  protected _defaultIcon(): string {
    return "mdi:stove";
  }

  protected _extraTrackedIds(): string[] {
    const { hot_entity, pan_entity, error_entity, start_entity } = this._config;
    const ids = [hot_entity, pan_entity, error_entity, start_entity, ...(this._config.numbers ?? []).map((n) => n.entity)];
    for (const zone of this._config.zones ?? []) {
      ids.push(
        zone.power_entity,
        zone.temperature_entity,
        zone.remaining_time_entity,
        zone.program_entity,
        zone.hot_entity,
        zone.pan_entity,
      );
    }
    return ids.filter((id): id is string => Boolean(id));
  }

  /**
   * A zone is "idle" when it isn't drawing power - dimmed rather than hidden, so
   * the grid keeps a stable shape that matches the physical hob layout.
   */
  private _renderZone(zone: HonHobZoneConfig, index: number): TemplateResult {
    const powerState = this._entityState(zone.power_entity);
    const tempState = this._entityState(zone.temperature_entity);
    const remainingState = this._entityState(zone.remaining_time_entity);
    const programState = this._entityState(zone.program_entity);
    const hot = this._entityState(zone.hot_entity)?.state === "on";
    const panState = this._entityState(zone.pan_entity);
    const noPan = panState?.state === "off";

    const rawPower = powerState?.state ?? "";
    const power = ["unavailable", "unknown", ""].includes(rawPower.toLowerCase()) ? "–" : rawPower;
    const idle = OFF_POWER_STATES.includes(rawPower.toLowerCase());
    const label = zone.name || `Zone ${index + 1}`;

    const details = [
      programState && !idle && !isNoProgram(programState.state) ? programState.state : "",
      tempState && !["unavailable", "unknown"].includes(tempState.state) && !(idle && Number(tempState.state) === 0)
        ? `${tempState.state}${tempState.attributes.unit_of_measurement ?? ""}`
        : "",
      remainingState && !idle ? formatMinutes(remainingState.state) : "",
    ].filter(Boolean);

    return html`
      <div class="zone ${idle ? "idle" : ""}" title=${label}>
        <div class="zone-label">
          <span>${label}</span>
          <span class="zone-flags">
            ${hot ? html`<ha-icon class="hot" icon="mdi:heat-wave" title="Still hot"></ha-icon>` : nothing}
            ${noPan
              ? html`<ha-icon class="no-pan" icon="mdi:pot-mix-outline" title="No pan detected"></ha-icon>`
              : nothing}
          </span>
        </div>
        <div class="zone-power">${powerState ? power : "–"}</div>
        ${details.length > 0 ? html`<div class="zone-detail">${details.join(" · ")}</div>` : nothing}
      </div>
    `;
  }

  protected _hasDialogExtras(): boolean {
    return Boolean(this._config.start_entity || this._config.numbers?.length);
  }

  private _stepNumber(entityId: string, direction: 1 | -1): void {
    const numberState = this._entityState(entityId);
    const current = Number(numberState?.state);
    if (!numberState || !Number.isFinite(current)) {
      return;
    }
    const step = Number(numberState.attributes.step ?? 1);
    const min = Number(numberState.attributes.min ?? -Infinity);
    const max = Number(numberState.attributes.max ?? Infinity);
    const next = Math.min(max, Math.max(min, current + direction * step));
    void this.hass.callService("number", "set_value", { entity_id: entityId, value: next });
  }

  /** Temperature / power-management steppers and the Start Program button. */
  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    const startEntity = this._config.start_entity;
    return html`
      ${(this._config.numbers ?? []).map((n) => {
        const numberState = this._entityState(n.entity);
        if (!numberState) {
          return nothing;
        }
        const unit = numberState.attributes.unit_of_measurement ?? "";
        return renderStepper({
          label: n.name || numberState.attributes.friendly_name || n.entity,
          value: `${numberState.state}${unit ? ` ${unit}` : ""}`,
          onLower: () => this._stepNumber(n.entity, -1),
          onRaise: () => this._stepNumber(n.entity, 1),
        });
      })}
      ${startEntity && this._entityState(startEntity)
        ? html`
            <div class="dialog-actions">
              <button
                class="dialog-btn primary"
                @click=${() => void this.hass.callService("button", "press", { entity_id: startEntity })}
              >
                Start program
              </button>
            </div>
          `
        : nothing}
    `;
  }

  /** Zone grid, then the hob-wide safety row - the latter only when triggered. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    const zones = this._config.zones ?? [];
    const stillHot = this._entityState(this._config.hot_entity)?.state === "on";
    const noPan = this._entityState(this._config.pan_entity)?.state === "off";
    const errorState = this._entityState(this._config.error_entity);
    const error =
      errorState && !NO_ERROR_STATES.includes(errorState.state.toLowerCase()) ? errorState.state : undefined;

    if (zones.length === 0 && !stillHot && !noPan && !error) {
      return nothing;
    }

    return html`
      ${zones.length > 0
        ? html`<div class="zones">${zones.map((zone, index) => this._renderZone(zone, index))}</div>`
        : nothing}
      ${stillHot || noPan || error
        ? html`
            <div class="warnings">
              ${stillHot
                ? html`
                    <span class="warning"
                      ><ha-icon icon="mdi:heat-wave"></ha-icon> Surface still hot</span
                    >
                  `
                : nothing}
              ${noPan
                ? html`
                    <span class="warning"
                      ><ha-icon icon="mdi:pot-mix-outline"></ha-icon> No pan detected</span
                    >
                  `
                : nothing}
              ${error
                ? html`
                    <span class="warning error"
                      ><ha-icon icon="mdi:alert-circle-outline"></ha-icon> ${error}</span
                    >
                  `
                : nothing}
            </div>
          `
        : nothing}
    `;
  }

  static get styles(): CSSResultGroup {
    return hobStyles;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hon-hob-card": HonHobCard;
  }
}

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "hon-hob-card",
  name: "Haier hOn Induction Hob",
  description:
    "Card for a Haier hOn induction hob: a per-zone grid (Z1-Z4) of power, temperature and remaining time " +
    "with still-hot and no-pan flags, plus hob-wide tiles and warnings.",
  preview: false,
});
