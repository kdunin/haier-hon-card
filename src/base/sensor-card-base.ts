import { LitElement, html, nothing } from "lit";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCard } from "custom-card-helpers";

import type { HonSensorCardConfig } from "../types";
import { dialogStyles, renderDialog, renderSection } from "../util/dialog";
import { formatOptionLabel } from "../util/format";
import type { StatusPill } from "../util/card-ui";
import { ACCENTS, cardStyles, renderHeader, renderTiles, tileFromEntity } from "../util/card-ui";
import {
  controlStyles,
  fireMoreInfo,
  renderProgramSelect,
  renderToggleChips,
  selectOption,
  toggleEntity,
} from "../util/controls";

export const sensorCardStyles: CSSResultGroup = [controlStyles, dialogStyles, cardStyles];

/**
 * Shared implementation for status/air-quality appliances (air purifier,
 * hood): a header colored by an on/off status entity, a grid of read-only
 * value tiles, an optional mode select, and toggle chips.
 */
export abstract class HonSensorCardBase<TConfig extends HonSensorCardConfig = HonSensorCardConfig>
  extends LitElement
  implements LovelaceCard
{
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() protected _config!: TConfig;

  /** Whether the settings dialog is open. */
  @state() protected _dialogOpen = false;

  public setConfig(config: TConfig): void {
    if (!config.tiles || config.tiles.length === 0) {
      throw new Error('"tiles" must list at least one { entity: ... }');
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

  /** Entity ids (beyond the shared sensor fields) this card should also watch for changes. */
  protected _extraTrackedIds(): string[] {
    return [];
  }

  private _trackedEntityIds(): string[] {
    const ids = this._config.tiles.map((tile) => tile.entity);
    if (this._config.status_entity) {
      ids.push(this._config.status_entity);
    }
    if (this._config.mode_entity) {
      ids.push(this._config.mode_entity);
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
    return "Appliance";
  }

  /** Header badge icon when the config sets none; override per appliance (e.g. mdi:air-purifier). */
  protected _defaultIcon(): string {
    return "mdi:information-outline";
  }

  /** Header badge colour when the config sets none. */
  protected _defaultAccent(): string {
    return ACCENTS.purifier;
  }

  /** Label of the mode select in the settings dialog. */
  protected _modeLabel(): string {
    return "Mode";
  }

  /** Header status pill: On/Off from `status_entity`. */
  protected _statusPill(): StatusPill | undefined {
    const statusState = this._entityState(this._config.status_entity);
    if (!statusState) {
      return undefined;
    }
    if (["unavailable", "unknown"].includes(statusState.state)) {
      return { label: "Unavailable", tone: "idle" };
    }
    if (statusState.state === "on") {
      return { label: "On", tone: "ok" };
    }
    if (statusState.state === "off") {
      return { label: "Off", tone: "idle" };
    }
    return { label: formatOptionLabel(statusState.state), tone: "ok" };
  }

  /** Extension point: extra rows rendered between the tiles and the mode select. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    return nothing;
  }

  /** Extension point: extra controls rendered in the settings dialog (below the mode select and toggles). */
  protected _renderDialogExtras(): TemplateResult | typeof nothing {
    return nothing;
  }

  /** Extension point: whether `_renderDialogExtras` has anything to show, so tapping opens the dialog. */
  protected _hasDialogExtras(): boolean {
    return false;
  }

  private _hasDialog(): boolean {
    return Boolean(this._config.mode_entity || this._config.toggles?.length || this._hasDialogExtras());
  }

  protected _closeDialog = (): void => {
    this._dialogOpen = false;
  };

  protected render(): TemplateResult {
    if (!this._config || !this.hass) {
      return html``;
    }

    const statusState = this._entityState(this._config.status_entity);
    const name = this._config.name || statusState?.attributes.friendly_name || this._defaultName();
    const pill = this._statusPill();
    const headerEntity = this._config.status_entity ?? this._config.mode_entity;
    const hasDialog = this._hasDialog();
    const modeState = this._entityState(this._config.mode_entity);
    const mode =
      modeState && !["unavailable", "unknown"].includes(modeState.state) ? formatOptionLabel(modeState.state) : "";

    return html`
      <ha-card
        class=${hasDialog || headerEntity ? "tappable" : ""}
        @click=${() => (hasDialog ? (this._dialogOpen = true) : fireMoreInfo(this, headerEntity))}
      >
        ${renderHeader(this, {
          icon: this._config.icon ?? this._defaultIcon(),
          accent: pill?.label === "Unavailable" ? ACCENTS.unavailable : (this._config.color ?? this._defaultAccent()),
          name,
          nameEntity: headerEntity,
          sub: mode,
          pill,
          chevron: hasDialog,
        })}
        ${renderTiles(this, this._config.tiles.map((tile) => tileFromEntity(this.hass, tile)))}
        ${this._renderExtraRows()}
        ${this._dialogOpen
          ? renderDialog({
              title: name,
              subtitle: pill?.label,
              onClose: this._closeDialog,
              content: html`
                ${modeState
                  ? html`${renderSection(this._modeLabel())}${renderProgramSelect(
                      this.hass,
                      this._config.mode_entity,
                      (id, option) => selectOption(this.hass, id, option),
                      this._modeLabel(),
                    )}`
                  : nothing}
                ${(this._config.toggles ?? []).some((toggle) => this._entityState(toggle.entity))
                  ? html`${renderSection("Options")}${renderToggleChips(this.hass, this._config.toggles, (id) =>
                      toggleEntity(this.hass, id),
                    )}`
                  : nothing}
                ${this._renderDialogExtras()}
              `,
            })
          : nothing}
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return sensorCardStyles;
  }
}
