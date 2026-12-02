import { LitElement, css, html, nothing } from "lit";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCard } from "custom-card-helpers";

import type { HonClimateCardConfig, HonClimateZoneConfig } from "../types";
import { dialogStyles, renderDialog, renderStepper } from "../util/dialog";
import {
  controlStyles,
  fireMoreInfo,
    renderProgramSelect,
  renderToggleChips,
  selectOption,
  toggleEntity,
} from "../util/controls";

const TEMP_STEP = 0.5;

/** Sentinel the hOn integration's climate entities report when the zone has no reading. */
const NO_READING = -38;

export const climateCardStyles: CSSResultGroup = [
  controlStyles,
  dialogStyles,
  css`
    ha-card {
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      cursor: pointer;
    }
    .header {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .header ha-icon {
      --mdc-icon-size: 28px;
    }
    .header .name {
      flex: 1;
      min-width: 0;
      font-weight: 500;
      color: var(--primary-text-color);
    }
    .header .status {
      font-size: 0.85em;
      color: var(--secondary-text-color);
    }
    .header .headline {
      font-size: 1.1em;
      font-weight: 600;
      color: var(--primary-text-color);
      white-space: nowrap;
    }
    .zones {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 20px;
    }
    .zone {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .zone-label {
      font-size: 0.85em;
      color: var(--secondary-text-color);
    }
    .current {
      font-size: 1.15em;
      font-weight: 600;
      color: var(--primary-text-color);
    }
    .target {
      font-size: 0.8em;
      color: var(--secondary-text-color);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--secondary-text-color);
      font-size: 0.85em;
    }
    .row ha-icon {
      --mdc-icon-size: 16px;
    }
    .not-found {
      color: var(--error-color);
    }
  `,
];

/**
 * Shared implementation for temperature-driven appliances (AC, oven,
 * fridge/freezer, wine cellar): 1-3 zones of current + target temperature,
 * an optional program/mode select, and toggle chips for extra switches.
 *
 * Deliberately doesn't reinvent HA's thermostat dial - this sits alongside
 * or replaces the built-in `thermostat` card for appliances where you want
 * several zones and extra controls in one compact card.
 */
export abstract class HonClimateCardBase<TConfig extends HonClimateCardConfig = HonClimateCardConfig>
  extends LitElement
  implements LovelaceCard
{
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() protected _config!: TConfig;

  /** Whether the settings dialog is open. */
  @state() protected _dialogOpen = false;

  public setConfig(config: TConfig): void {
    if (!config.zones || config.zones.length === 0) {
      throw new Error('"zones" must list at least one { climate_entity: ... }');
    }
    this._config = config;
  }

  public getCardSize(): number {
    return 2;
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has("_config") || changedProps.has("_dialogOpen")) {
      return true;
    }
    if (!this._config || !changedProps.has("hass")) {
      return false;
    }
    const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
    if (!oldHass) {
      return true;
    }
    return this._trackedEntityIds().some((id) => oldHass.states[id] !== this.hass.states[id]);
  }

  /** Entity ids (beyond the shared climate fields) this card should also watch for changes. */
  protected _extraTrackedIds(): string[] {
    return [];
  }

  private _trackedEntityIds(): string[] {
    const ids = this._config.zones.flatMap((zone) => [zone.climate_entity, zone.temperature_entity ?? ""]).filter(Boolean);
    if (this._config.program_entity) {
      ids.push(this._config.program_entity);
    }
    if (this._config.status_entity) {
      ids.push(this._config.status_entity);
    }
    for (const toggle of this._config.toggles ?? []) {
      ids.push(toggle.entity);
    }
    ids.push(...this._extraTrackedIds());
    return ids;
  }

  protected _entityState(entityId?: string) {
    return entityId ? this.hass.states[entityId] : undefined;
  }

  protected _defaultName(): string {
    return "Climate";
  }

  /** Extension point: extra rows rendered between the zones and the program select. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    return nothing;
  }

  protected _step(zone: HonClimateZoneConfig, delta: number): void {
    const zoneState = this._entityState(zone.climate_entity);
    if (!zoneState) {
      return;
    }
    const current = Number(zoneState.attributes.temperature);
    if (!Number.isFinite(current)) {
      return;
    }
    const min = Number(zoneState.attributes.min_temp ?? -Infinity);
    const max = Number(zoneState.attributes.max_temp ?? Infinity);
    const entityStep = Number(zoneState.attributes.target_temp_step);
    // Without target_temp_step, fall back to whole degrees when the entity only deals in whole
    // numbers (hOn fridges and ACs truncate fractions, so +0.5 would silently do nothing).
    const wholeOnly = [current, min, max].every((n) => !Number.isFinite(n) || Number.isInteger(n));
    const step = Number.isFinite(entityStep) && entityStep > 0 ? entityStep : wholeOnly ? 1 : Math.abs(delta);
    // Snap to the entity's step grid (anchored at min_temp) so values like 179 become valid.
    const origin = Number.isFinite(min) ? min : 0;
    const direction = delta < 0 ? -1 : 1;
    const steps = (current - origin) / step;
    const snapped = direction > 0 ? Math.floor(steps + 1e-9) + 1 : Math.ceil(steps - 1e-9) - 1;
    const next = Math.min(max, Math.max(min, Number((origin + snapped * step).toFixed(4))));
    void this.hass.callService("climate", "set_temperature", {
      entity_id: zone.climate_entity,
      temperature: next,
    });
  }

  /** Extension point: lets a card hide its zone readings (e.g. an idle oven). */
  protected _hideZones(): boolean {
    return false;
  }

  /** Extension point: compact status shown in the header (e.g. the oven's preheat progress). */
  protected _renderHeaderExtra(): TemplateResult | typeof nothing {
    return nothing;
  }

  /** Extension point: extra controls rendered at the bottom of the settings dialog. */
  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    return nothing;
  }

  protected _closeDialog = (): void => {
    this._dialogOpen = false;
  };

  private _renderZone(zone: HonClimateZoneConfig): TemplateResult {
    const zoneState = this._entityState(zone.climate_entity);
    if (!zoneState) {
      return html`<div class="not-found">Entity not found: ${zone.climate_entity}</div>`;
    }
    // hOn reports -38 as "no reading"; prefer the zone's own sensor when configured.
    const sensorState = this._entityState(zone.temperature_entity);
    const sensorValue = sensorState ? Number(sensorState.state) : NaN;
    const raw = Number.isFinite(sensorValue) ? sensorValue : zoneState.attributes.current_temperature;
    const current = Number(raw) === NO_READING ? null : raw;
    const target = zoneState.attributes.temperature;
    const unit = this.hass.config?.unit_system?.temperature ?? "";
    const label = zone.name || zoneState.attributes.friendly_name || "Zone";
    const off = zoneState.state === "off";

    return html`
      <div class="zone">
        ${this._config.zones.length > 1 ? html`<span class="zone-label">${label}</span>` : nothing}
        <span class="current">${current != null ? `${current}${unit}` : "–"}</span>
        ${!off && target != null ? html`<span class="target">→ ${target}${unit}</span>` : nothing}
      </div>
    `;
  }

  private _renderDialog(name: string): TemplateResult | typeof nothing {
    if (!this._dialogOpen) {
      return nothing;
    }
    const unit = this.hass.config?.unit_system?.temperature ?? "";
    return renderDialog({
      title: name,
      onClose: this._closeDialog,
      content: html`
        ${this._config.zones.map((zone) => {
          const zoneState = this._entityState(zone.climate_entity);
          const target = zoneState?.attributes.temperature;
          if (!zoneState || target == null) {
            return nothing;
          }
          const label =
            zone.name ||
            (this._config.zones.length === 1 ? this._config.name : undefined) ||
            zoneState.attributes.friendly_name ||
            "Target";
          return renderStepper({
            label: `${label} target`,
            value: `${target}${unit}`,
            onLower: () => this._step(zone, -TEMP_STEP),
            onRaise: () => this._step(zone, TEMP_STEP),
          });
        })}
        ${renderProgramSelect(this.hass, this._config.program_entity, (id, option) =>
          selectOption(this.hass, id, option),
        )}
        ${renderToggleChips(this.hass, this._config.toggles, (id) => toggleEntity(this.hass, id))}
        ${this._renderDialogExtras()}
      `,
    });
  }

  protected render(): TemplateResult {
    if (!this._config || !this.hass) {
      return html``;
    }

    const statusState = this._entityState(this._config.status_entity);
    const name = this._config.name || statusState?.attributes.friendly_name || this._defaultName();

    return html`
      <ha-card @click=${() => (this._dialogOpen = true)}>
        <div class="header" title=${name}>
          <div
            class="name clickable-title"
            @click=${(e: Event) => {
              e.stopPropagation();
              fireMoreInfo(this, this._config.status_entity ?? this._config.zones?.[0]?.climate_entity);
            }}
          >
            ${name}
          </div>
          ${this._renderHeaderExtra()}
        </div>
        ${this._hideZones() ? nothing : html`<div class="zones">${this._config.zones.map((zone) => this._renderZone(zone))}</div>`}
        ${this._renderExtraRows()}
        ${this._renderDialog(name)}
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return climateCardStyles;
  }
}
