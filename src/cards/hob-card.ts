import { html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

import { HonSensorCardBase, sensorCardStyles } from "../base/sensor-card-base";
import type { HonHobCardConfig, HonHobZoneConfig } from "../types";
import { renderActions, renderNote, renderNumberSteppers } from "../util/dialog";
import { formatMinutes, isNoProgram } from "../util/format";
import type { TileSpec } from "../util/card-ui";
import { ACCENTS, renderChips, renderTiles } from "../util/card-ui";

/** Error sensor values that mean "nothing wrong", so no error row is rendered. */
const NO_ERROR_STATES = ["ok", "none", "no_error", "0", "unknown", "unavailable"];

/** Power-sensor values that mean the zone isn't cooking. */
const OFF_POWER_STATES = ["0", "off", "unknown", "unavailable", ""];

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
    return "mdi:pot-steam-outline";
  }

  protected _defaultAccent(): string {
    return ACCENTS.hob;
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
  private _zoneTile(zone: HonHobZoneConfig, index: number): TileSpec {
    const powerState = this._entityState(zone.power_entity);
    const tempState = this._entityState(zone.temperature_entity);
    const remainingState = this._entityState(zone.remaining_time_entity);
    const programState = this._entityState(zone.program_entity);
    const hot = this._entityState(zone.hot_entity)?.state === "on";
    const noPan = this._entityState(zone.pan_entity)?.state === "off";

    const rawPower = powerState?.state ?? "";
    const power = ["unavailable", "unknown", ""].includes(rawPower.toLowerCase()) ? "–" : rawPower;
    const idle = OFF_POWER_STATES.includes(rawPower.toLowerCase());

    const details = [
      programState && !idle && !isNoProgram(programState.state) ? programState.state : "",
      tempState && !["unavailable", "unknown"].includes(tempState.state) && !(idle && Number(tempState.state) === 0)
        ? `${tempState.state}${tempState.attributes.unit_of_measurement ?? ""}`
        : "",
      remainingState && !idle ? formatMinutes(remainingState.state) : "",
    ].filter(Boolean);

    return {
      label: zone.name || `Zone ${index + 1}`,
      value: power,
      entity: zone.power_entity,
      idle: idle && !hot,
      detail: details.join(" · "),
      flags: [
        ...(hot ? [{ icon: "mdi:heat-wave", title: "Still hot", tone: "warn" as const }] : []),
        ...(noPan ? [{ icon: "mdi:pot-mix-outline", title: "No pan detected", tone: "idle" as const }] : []),
      ],
    };
  }

  protected _hasDialogExtras(): boolean {
    return Boolean(this._config.start_entity || this._config.numbers?.length);
  }

  protected _modeLabel(): string {
    return "Program";
  }

  /** Temperature / power-management steppers and the Start Program button. */
  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    const startEntity = this._config.start_entity;
    const canStart = Boolean(startEntity && this._entityState(startEntity));
    return html`
      ${renderNumberSteppers(this.hass, this._config.numbers)}
      ${canStart
        ? html`
            ${renderActions([
              {
                label: "Start program",
                primary: true,
                onClick: () => void this.hass.callService("button", "press", { entity_id: startEntity }),
              },
            ])}
            ${renderNote("The hob can be started but not stopped from Home Assistant: the integration has no stop command.")}
          `
        : nothing}
    `;
  }

  /** Zone tiles, then hob-wide chips: hot/cool, pan, and an error when there is one. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    const zones = this._config.zones ?? [];
    const hotState = this._entityState(this._config.hot_entity);
    const panState = this._entityState(this._config.pan_entity);
    const errorState = this._entityState(this._config.error_entity);
    const error =
      errorState && !NO_ERROR_STATES.includes(errorState.state.toLowerCase()) ? errorState.state : undefined;
    const known = (state?: string) => state === "on" || state === "off";

    return html`
      ${renderTiles(
        this,
        zones.map((zone, index) => this._zoneTile(zone, index)),
        true,
      )}
      ${renderChips(this, [
        hotState && known(hotState.state)
          ? hotState.state === "on"
            ? { label: "Surface still hot", icon: "mdi:heat-wave", tone: "warn", entity: this._config.hot_entity }
            : { label: "Cool", entity: this._config.hot_entity }
          : undefined,
        panState && known(panState.state)
          ? { label: panState.state === "on" ? "Pan detected" : "No pan", entity: this._config.pan_entity }
          : undefined,
        error ? { label: error, icon: "mdi:alert-circle-outline", tone: "error", entity: this._config.error_entity } : undefined,
      ])}
    `;
  }

  static get styles(): CSSResultGroup {
    return sensorCardStyles;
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
