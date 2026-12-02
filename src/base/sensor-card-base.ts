import { LitElement, css, html, nothing } from "lit";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCard } from "custom-card-helpers";

import type { HonSensorCardConfig, HonSensorTileConfig } from "../types";
import { dialogStyles, renderDialog } from "../util/dialog";
import { formatBinaryState } from "../util/format";
import {
  controlStyles,
  fireMoreInfo,
  renderProgramSelect,
  renderToggleChips,
  selectOption,
  toggleEntity,
} from "../util/controls";

export const sensorCardStyles: CSSResultGroup = [
  controlStyles,
  dialogStyles,
  css`
    ha-card {
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    ha-card.tappable {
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
    .tiles {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
    }
    .tile {
      display: flex;
      align-items: baseline;
      gap: 4px;
    }
    .tile ha-icon {
      display: none;
    }
    .tile-value {
      font-weight: 600;
      color: var(--primary-text-color);
    }
    .tile-value .unit {
      font-size: 0.75em;
      font-weight: 400;
      color: var(--secondary-text-color);
      margin-left: 2px;
    }
    .tile-label {
      font-size: 0.8em;
      color: var(--secondary-text-color);
    }
  `,
];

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

  /** Header icon; override per appliance (e.g. mdi:air-purifier). */
  protected _defaultIcon(): string {
    return "mdi:information-outline";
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

  private _renderTile(tile: HonSensorTileConfig): TemplateResult | typeof nothing {
    const tileState = this._entityState(tile.entity);
    if (!tileState) {
      return nothing;
    }
    const label = tile.name || tileState.attributes.friendly_name || tile.entity;
    const isBinary = tile.entity.startsWith("binary_sensor.");
    const unavailable = ["unavailable", "unknown"].includes(tileState.state);
    const unit = unavailable || isBinary ? "" : (tile.unit ?? tileState.attributes.unit_of_measurement ?? "");
    const value = isBinary
      ? formatBinaryState(tileState.state, tileState.attributes.device_class)
      : unavailable
        ? "–"
        : tileState.state;
    return html`
      <div class="tile" title=${label}>
        <ha-icon icon=${tile.icon || "mdi:circle-medium"}></ha-icon>
        <div class="tile-value">${value}${unit ? html`<span class="unit">${unit}</span>` : nothing}</div>
        <div class="tile-label">${label}</div>
      </div>
    `;
  }

  protected render(): TemplateResult {
    if (!this._config || !this.hass) {
      return html``;
    }

    const statusState = this._entityState(this._config.status_entity);
    const name = this._config.name || statusState?.attributes.friendly_name || this._defaultName();
    const isOn = statusState?.state === "on";
    const headerColor = statusState
      ? isOn
        ? "var(--state-active-color, #039be5)"
        : "var(--disabled-text-color)"
      : "var(--primary-text-color)";

    const headerEntity = this._config.status_entity ?? this._config.mode_entity;
    const hasDialog = this._hasDialog();
    const modeState = this._entityState(this._config.mode_entity);

    return html`
      <ha-card
        class=${hasDialog || headerEntity ? "tappable" : ""}
        @click=${() => (hasDialog ? (this._dialogOpen = true) : fireMoreInfo(this, headerEntity))}
      >
        <div class="header" title=${name}>
          <ha-icon .icon=${this._defaultIcon()} style="color: ${headerColor}"></ha-icon>
          <div
            class="name ${headerEntity ? "clickable-title" : ""}"
            @click=${(e: Event) => {
              if (headerEntity) {
                e.stopPropagation();
                fireMoreInfo(this, headerEntity);
              }
            }}
          >
            ${name}
          </div>
          ${modeState ? html`<span class="status">${modeState.state}</span>` : nothing}
        </div>
        <div class="tiles">${this._config.tiles.map((tile) => this._renderTile(tile))}</div>
        ${this._renderExtraRows()}
        ${this._dialogOpen
          ? renderDialog({
              title: name,
              onClose: this._closeDialog,
              content: html`
                ${renderProgramSelect(this.hass, this._config.mode_entity, (id, option) =>
                  selectOption(this.hass, id, option),
                )}
                ${renderToggleChips(this.hass, this._config.toggles, (id) => toggleEntity(this.hass, id))}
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
