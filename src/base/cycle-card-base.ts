import { LitElement, css, html, nothing } from "lit";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCard } from "custom-card-helpers";

import { DEFAULT_STATUS_META, STATUS_META, UNAVAILABLE_STATES } from "../const";
import type { HonCycleCardConfig } from "../types";
import {
  controlStyles,
  fireMoreInfo,
  renderSelectRow,
  renderToggleChips,
  selectOption,
  stepNumber,
  toggleEntity,
} from "../util/controls";
import { dialogStyles, renderDialog, renderProgressBar, renderStepper } from "../util/dialog";
import { formatMinutes, isNoProgram } from "../util/format";

const BASE_TRACKED_KEYS: (keyof HonCycleCardConfig)[] = [
  "status_entity",
  "program_entity",
  "phase_entity",
  "remaining_time_entity",
  "total_time_entity",
  "door_entity",
  "power_entity",
  "pause_entity",
];

export const cycleCardStyles: CSSResultGroup = [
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
  .header > ha-icon {
    --mdc-icon-size: 28px;
  }
  .title {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }
  .name {
    font-weight: 500;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status {
    font-size: 0.85em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .remaining {
    font-size: 1.1em;
    font-weight: 600;
    color: var(--primary-text-color);
    white-space: nowrap;
  }
  .door {
    --mdc-icon-size: 18px;
    color: var(--disabled-text-color);
  }
  .door.open {
    color: var(--warning-color, #ff9800);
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
    padding: 16px;
    color: var(--error-color);
  }
  .dialog .toggles {
    margin-top: 4px;
  }
`,
];

/**
 * Shared implementation for "program cycle" appliances: a status/program/phase/
 * remaining-time header, an optional door indicator, and optional start/stop +
 * pause buttons. Used by the washing machine and dishwasher cards.
 *
 * Subclasses register their own `@customElement` tag and can override
 * `_defaultName`, `_extraTrackedKeys` and `_renderExtraRows` to add
 * appliance-specific content (e.g. the dishwasher's salt/rinse-aid warnings).
 */
export abstract class HonCycleCardBase<TConfig extends HonCycleCardConfig = HonCycleCardConfig>
  extends LitElement
  implements LovelaceCard
{
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() protected _config!: TConfig;

  /** Whether the settings dialog is open. */
  @state() private _dialogOpen = false;

  /** Largest remaining time (minutes) seen during the current cycle; the progress bar's 100%. */
  private _totalMinutes = 0;

  public setConfig(config: TConfig): void {
    if (!config.status_entity) {
      throw new Error('"status_entity" is required (the appliance\'s Machine Status sensor)');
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

  /** Config keys (beyond the shared cycle fields) this card should also watch for changes. */
  protected _extraTrackedKeys(): (keyof TConfig)[] {
    return [];
  }

  private _trackedEntityIds(): string[] {
    const keys = [...(BASE_TRACKED_KEYS as (keyof TConfig)[]), ...this._extraTrackedKeys()];
    const ids = keys
      .map((key) => this._config[key] as unknown as string | undefined)
      .filter((id): id is string => Boolean(id));
    for (const select of this._config.selects ?? []) {
      ids.push(select.entity);
    }
    for (const toggle of this._config.toggles ?? []) {
      ids.push(toggle.entity);
    }
    for (const number of this._config.numbers ?? []) {
      ids.push(number.entity);
    }
    return ids;
  }

  protected _entityState(entityId?: string) {
    return entityId ? this.hass.states[entityId] : undefined;
  }

  /** Fallback name used when neither config.name nor a derivable friendly_name is available. */
  protected _defaultName(): string {
    return "Appliance";
  }

  /** Strips the status entity's own name from its friendly_name, e.g. "Dish Washer Machine Status" -> "Dish Washer". */
  protected _deviceName(friendlyName?: string): string {
    if (!friendlyName) {
      return this._defaultName();
    }
    return friendlyName.replace(/\s+(Machine Status)$/i, "");
  }

  /** Extension point: extra rows rendered between the remaining-time row and the start/stop actions. */
  protected _renderExtraRows(): TemplateResult | typeof nothing {
    return nothing;
  }

  /** Tracks the cycle's total length: the largest remaining time seen, or `total_time_entity` when set. */
  protected willUpdate(): void {
    if (!this._config || !this.hass) {
      return;
    }
    const status = this._entityState(this._config.status_entity)?.state.toLowerCase();
    if (status !== "running" && status !== "pause") {
      this._totalMinutes = 0;
      return;
    }
    const remaining = Number(this._entityState(this._config.remaining_time_entity)?.state);
    const configured = Number(this._entityState(this._config.total_time_entity)?.state);
    const candidates = [this._totalMinutes, remaining, configured].filter((n) => Number.isFinite(n));
    this._totalMinutes = candidates.length > 0 ? Math.max(...candidates) : 0;
  }

  private _hasControls(): boolean {
    const c = this._config;
    return Boolean(c.power_entity || c.pause_entity || c.selects?.length || c.toggles?.length || c.numbers?.length);
  }

  private _onCardTap(): void {
    if (this._hasControls()) {
      this._dialogOpen = true;
    } else {
      fireMoreInfo(this, this._config.status_entity);
    }
  }

  private _renderDialog(name: string, statusLabel: string, isRunning: boolean): TemplateResult | typeof nothing {
    if (!this._dialogOpen) {
      return nothing;
    }
    const selects = this._config.selects ?? [];
    const onSelect = (id: string, option: string) => selectOption(this.hass, id, option);
    const powerEntity = this._config.power_entity;
    const pauseEntity = this._config.pause_entity;
    return renderDialog({
      title: name,
      subtitle: statusLabel,
      onClose: () => {
        this._dialogOpen = false;
      },
      content: html`
        ${selects.map((select) => renderSelectRow(this.hass, select, onSelect))}
        ${(this._config.numbers ?? []).map((n) => {
          const numberState = this._entityState(n.entity);
          if (!numberState) {
            return nothing;
          }
          const unit = numberState.attributes.unit_of_measurement ?? "";
          return renderStepper({
            label: n.name || numberState.attributes.friendly_name || n.entity,
            value: `${numberState.state}${unit ? ` ${unit}` : ""}`,
            onLower: () => stepNumber(this.hass, n.entity, -1),
            onRaise: () => stepNumber(this.hass, n.entity, 1),
          });
        })}
        ${renderToggleChips(this.hass, this._config.toggles, (id) => toggleEntity(this.hass, id))}
        ${powerEntity || pauseEntity
          ? html`
              <div class="dialog-actions">
                ${powerEntity
                  ? html`
                      <button
                        class="dialog-btn ${isRunning ? "" : "primary"}"
                        @click=${() => toggleEntity(this.hass, powerEntity)}
                      >
                        ${isRunning ? "Stop" : "Start"}
                      </button>
                    `
                  : nothing}
                ${pauseEntity
                  ? html`
                      <button class="dialog-btn" @click=${() => toggleEntity(this.hass, pauseEntity)}>
                        Pause / resume
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}
      `,
    });
  }

  protected render(): TemplateResult {
    if (!this._config || !this.hass) {
      return html``;
    }

    const statusState = this._entityState(this._config.status_entity);
    if (!statusState) {
      return html`
        <ha-card>
          <div class="not-found">Entity not found: ${this._config.status_entity}</div>
        </ha-card>
      `;
    }

    const programState = this._entityState(this._config.program_entity);
    const phaseState = this._entityState(this._config.phase_entity);
    const remainingState = this._entityState(this._config.remaining_time_entity);
    const doorState = this._entityState(this._config.door_entity);

    const statusKey = statusState.state.toLowerCase();
    const isUnavailable = UNAVAILABLE_STATES.includes(statusKey);
    const meta = isUnavailable
      ? DEFAULT_STATUS_META
      : (STATUS_META[statusKey] ?? { ...DEFAULT_STATUS_META, label: statusState.state });
    const name = this._config.name || this._deviceName(statusState.attributes.friendly_name);
    const isRunning = statusKey === "running";
    const isActive = isRunning || statusKey === "pause";
    const doorOpen = doorState?.state === "on";

    const remaining = Number(remainingState?.state);
    const showProgress = isActive && this._totalMinutes > 0 && Number.isFinite(remaining);
    const percent = showProgress ? ((this._totalMinutes - remaining) / this._totalMinutes) * 100 : 0;
    const showRemaining = remainingState && isActive;

    const statusLine = [meta.label, isActive ? phaseState?.state : undefined].filter(Boolean).join(" · ");
    const programText = programState && !isNoProgram(programState.state) ? programState.state : "";

    return html`
      <ha-card class="tappable" @click=${() => this._onCardTap()}>
        <div class="header" title=${name}>
          <ha-icon .icon=${meta.icon} style="color: ${meta.color}"></ha-icon>
          <div class="title">
            <div
              class="name clickable-title"
              @click=${(e: Event) => {
                e.stopPropagation();
                fireMoreInfo(this, this._config.status_entity);
              }}
            >
              ${name}
            </div>
            <div class="status" style="color: ${meta.color}">${statusLine}</div>
          </div>
          ${showRemaining ? html`<span class="remaining">${formatMinutes(remainingState.state)}</span>` : nothing}
          ${doorState
            ? html`
                <ha-icon
                  class="door ${doorOpen ? "open" : ""}"
                  .icon=${doorOpen ? "mdi:door-open" : "mdi:door-closed-lock"}
                  title=${doorOpen ? "Door open" : "Door closed"}
                  @click=${(e: Event) => {
                    e.stopPropagation();
                    fireMoreInfo(this, this._config.door_entity);
                  }}
                ></ha-icon>
              `
            : nothing}
        </div>
        ${showProgress ? renderProgressBar(percent, meta.color) : nothing}
        ${programText ? html`<div class="row">${programText}</div>` : nothing}
        ${this._renderExtraRows()}
        ${this._renderDialog(name, statusLine, isRunning)}
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return cycleCardStyles;
  }
}
