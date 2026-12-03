import { LitElement, html, nothing } from "lit";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCard } from "custom-card-helpers";

import type { HonClimateCardConfig, HonClimateZoneConfig } from "../types";
import { dialogStyles, renderDialog, renderSection, renderStepper } from "../util/dialog";
import {
  controlStyles,
  renderProgramSelect,
  renderToggleChips,
  selectOption,
  toggleEntity,
} from "../util/controls";
import type { ChipSpec, StatusPill, TileSpec } from "../util/card-ui";
import { ACCENTS, cardStyles, renderChips, renderHeader, renderTiles } from "../util/card-ui";
import { formatOptionLabel } from "../util/format";

const TEMP_STEP = 0.5;

/** Sentinel the hOn integration's climate entities report when the zone has no reading. */
const NO_READING = -38;

export const climateCardStyles: CSSResultGroup = [controlStyles, dialogStyles, cardStyles];

/** Labels for a climate entity's hvac mode, shown in the header pill. */
const HVAC_PILLS: Record<string, StatusPill> = {
  off: { label: "Off", tone: "idle" },
  cool: { label: "Cooling", tone: "ok" },
  heat: { label: "Heating", tone: "warn" },
  heat_cool: { label: "Auto", tone: "ok" },
  auto: { label: "Auto", tone: "ok" },
  dry: { label: "Drying", tone: "ok" },
  fan_only: { label: "Fan", tone: "ok" },
};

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

  /** Header badge icon when the config sets none; `name` is the resolved card name. */
  protected _defaultIcon(name: string): string {
    if (/fridge|refrigerator|freezer/i.test(name)) {
      return "mdi:fridge-outline";
    }
    if (/wine/i.test(name)) {
      return "mdi:glass-wine";
    }
    if (/\bair\b|\bac\b|condition/i.test(name)) {
      return "mdi:air-conditioner";
    }
    return "mdi:thermometer";
  }

  /** Header badge colour when the config sets none. */
  protected _defaultAccent(_name: string): string {
    return ACCENTS.fridge;
  }

  /** Header status pill; by default the first zone's hvac mode ("Cooling", "Off", ...). */
  protected _statusPill(): StatusPill | undefined {
    const zoneState = this._entityState(this._config.zones[0]?.climate_entity);
    if (!zoneState) {
      return undefined;
    }
    if (["unavailable", "unknown"].includes(zoneState.state)) {
      return { label: "Unavailable", tone: "idle" };
    }
    return HVAC_PILLS[zoneState.state] ?? { label: formatOptionLabel(zoneState.state), tone: "ok" };
  }

  /** Header subtitle; by default the program/mode select's current option. */
  protected _subtitle(): string {
    const programState = this._entityState(this._config.program_entity);
    if (!programState || ["unavailable", "unknown"].includes(programState.state)) {
      return "";
    }
    return formatOptionLabel(programState.state);
  }

  /** Extension point: extra controls rendered at the bottom of the settings dialog. */
  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    return nothing;
  }

  protected _closeDialog = (): void => {
    this._dialogOpen = false;
  };

  private _zoneTile(zone: HonClimateZoneConfig): TileSpec {
    const zoneState = this._entityState(zone.climate_entity);
    if (!zoneState) {
      return { label: "Entity not found", value: zone.climate_entity };
    }
    // hOn reports -38 as "no reading"; prefer the zone's own sensor when configured.
    const sensorState = this._entityState(zone.temperature_entity);
    const sensorValue = sensorState ? Number(sensorState.state) : NaN;
    const raw = Number.isFinite(sensorValue) ? sensorValue : zoneState.attributes.current_temperature;
    const current = raw == null || Number(raw) === NO_READING ? null : raw;
    const target = zoneState.attributes.temperature;
    const unit = this.hass.config?.unit_system?.temperature ?? "";
    const label =
      zone.name ||
      (this._config.zones.length > 1 ? zoneState.attributes.friendly_name : undefined) ||
      "Temperature";
    const off = zoneState.state === "off";
    return {
      label: !off && target != null ? `${label} · target ${target}` : label,
      value: current != null ? String(current) : "–",
      unit: current != null ? unit : "",
      entity: zone.temperature_entity && Number.isFinite(sensorValue) ? zone.temperature_entity : zone.climate_entity,
    };
  }

  /** On/off chips for the configured toggles; read-only on the card (the dialog toggles them). */
  private _toggleChips(): (ChipSpec | undefined)[] {
    return (this._config.toggles ?? []).map((toggle) => {
      const toggleState = this._entityState(toggle.entity);
      if (!toggleState) {
        return undefined;
      }
      const on = toggleState.state === "on";
      const label = toggle.name || toggleState.attributes.friendly_name || toggle.entity;
      return { label: `${label} ${on ? "on" : "off"}`, tone: on ? "info" : undefined, entity: toggle.entity };
    });
  }

  /** Settings dialog subtitle; by default the header pill's label. */
  protected _dialogSubtitle(): string {
    return this._statusPill()?.label ?? "";
  }

  private _renderDialog(name: string): TemplateResult | typeof nothing {
    if (!this._dialogOpen) {
      return nothing;
    }
    const unit = this.hass.config?.unit_system?.temperature ?? "";
    const single = this._config.zones.length === 1;
    const programEntity = this._config.program_entity;
    const hasProgram = Boolean(programEntity && this._entityState(programEntity));
    const hasToggles = (this._config.toggles ?? []).some((toggle) => this._entityState(toggle.entity));
    return renderDialog({
      title: name,
      subtitle: this._dialogSubtitle(),
      onClose: this._closeDialog,
      content: html`
        ${hasProgram
          ? html`${renderSection("Program")}${renderProgramSelect(this.hass, programEntity, (id, option) =>
              selectOption(this.hass, id, option),
            )}`
          : nothing}
        ${this._config.zones.map((zone) => {
          const zoneState = this._entityState(zone.climate_entity);
          const target = zoneState?.attributes.temperature;
          if (!zoneState || target == null) {
            return nothing;
          }
          const label = single
            ? "Target temperature"
            : `${zone.name || zoneState.attributes.friendly_name || "Zone"} target`;
          return renderStepper({
            label,
            value: `${target} ${unit}`.trim(),
            onLower: () => this._step(zone, -TEMP_STEP),
            onRaise: () => this._step(zone, TEMP_STEP),
          });
        })}
        ${hasToggles
          ? html`${hasProgram ? nothing : renderSection("Modes")}${renderToggleChips(
              this.hass,
              this._config.toggles,
              (id) => toggleEntity(this.hass, id),
            )}`
          : nothing}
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
    const pill = this._statusPill();
    const unavailable = pill?.label === "Unavailable";

    return html`
      <ha-card class="tappable" @click=${() => (this._dialogOpen = true)}>
        ${renderHeader(this, {
          icon: this._config.icon ?? this._defaultIcon(name),
          accent: unavailable ? ACCENTS.unavailable : (this._config.color ?? this._defaultAccent(name)),
          name,
          nameEntity: this._config.status_entity ?? this._config.zones?.[0]?.climate_entity,
          sub: this._subtitle(),
          pill,
          chevron: true,
        })}
        ${this._hideZones() ? nothing : renderTiles(this, this._config.zones.map((zone) => this._zoneTile(zone)))}
        ${this._renderExtraRows()}
        ${renderChips(this, this._toggleChips())}
        ${this._renderDialog(name)}
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return climateCardStyles;
  }
}
