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
  toggleEntity,
} from "../util/controls";
import type { DialogAction } from "../util/dialog";
import {
  dialogStyles,
  renderActions,
  renderDialog,
  renderNumberSteppers,
  renderSection,
} from "../util/dialog";
import { formatMinutes, isNoProgram } from "../util/format";
import type { ChipSpec } from "../util/card-ui";
import { ACCENTS, cardStyles, renderChips, renderHeader, renderProgress, renderTiles, tileFromEntity } from "../util/card-ui";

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
  cardStyles,
  css`
    .not-found {
      padding: 16px;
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
    for (const tile of this._config.tiles ?? []) {
      ids.push(tile.entity);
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

  /** Header badge icon when the config sets none; `name` is the resolved card name. */
  protected _defaultIcon(name: string): string {
    return /dry/i.test(name) && !/wash/i.test(name) ? "mdi:tumble-dryer" : "mdi:washing-machine";
  }

  /** Header badge colour when the config sets none. */
  protected _defaultAccent(name: string): string {
    return /dry/i.test(name) && !/wash/i.test(name) ? ACCENTS.dryer : ACCENTS.washer;
  }

  /** Extension point: extra status chips shown after the door chip (e.g. the dishwasher's salt and rinse aid). */
  protected _extraChips(): (ChipSpec | undefined)[] {
    return [];
  }

  /** Extension point: extra rows rendered at the bottom of the card. */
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

  private _renderDialog(name: string, subtitle: string, isActive: boolean, isPaused: boolean): TemplateResult | typeof nothing {
    if (!this._dialogOpen) {
      return nothing;
    }
    const [firstSelect, ...otherSelects] = (this._config.selects ?? []).filter((select) => this._entityState(select.entity));
    const onSelect = (id: string, option: string) => selectOption(this.hass, id, option);
    const powerEntity = this._config.power_entity;
    const pauseEntity = this._config.pause_entity;
    const hasToggles = (this._config.toggles ?? []).some((toggle) => this._entityState(toggle.entity));
    const actions: DialogAction[] = [];
    if (powerEntity) {
      actions.push({
        label: isActive ? "Stop" : "Start",
        primary: !isActive,
        onClick: () => toggleEntity(this.hass, powerEntity),
      });
    }
    if (pauseEntity && isActive) {
      actions.unshift({
        label: isPaused ? "Resume" : "Pause",
        primary: isPaused,
        onClick: () => toggleEntity(this.hass, pauseEntity),
      });
    }
    return renderDialog({
      title: name,
      subtitle,
      onClose: () => {
        this._dialogOpen = false;
      },
      content: html`
        ${firstSelect ? html`${renderSection("Program")}${renderSelectRow(this.hass, firstSelect, onSelect)}` : nothing}
        ${otherSelects.length > 0
          ? html`<div class="field-grid">${otherSelects.map((select) => renderSelectRow(this.hass, select, onSelect))}</div>`
          : nothing}
        ${renderNumberSteppers(this.hass, this._config.numbers)}
        ${hasToggles
          ? html`${renderSection("Options")}${renderToggleChips(this.hass, this._config.toggles, (id) =>
              toggleEntity(this.hass, id),
            )}`
          : nothing}
        ${renderActions(actions)}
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

    const remaining = Number(remainingState?.state);
    const hasRemaining = Number.isFinite(remaining) && remaining > 0;
    const percent =
      this._totalMinutes > 0 && Number.isFinite(remaining)
        ? ((this._totalMinutes - remaining) / this._totalMinutes) * 100
        : undefined;
    const phase = phaseState && !UNAVAILABLE_STATES.includes(phaseState.state.toLowerCase()) ? phaseState.state : "";
    const phaseLabel = phase ? `Phase: ${phase.replace(/_/g, " ").toLowerCase()}` : meta.label;
    const programText = programState && !isNoProgram(programState.state) ? programState.state : "";
    const accent = isUnavailable ? ACCENTS.unavailable : (this._config.color ?? this._defaultAccent(name));
    const progressColor = statusKey === "pause" ? "var(--warning-color, #ff9800)" : accent;

    const doorOpen = doorState?.state === "on";
    const doorChip: ChipSpec | undefined = doorState
      ? {
          label: doorOpen ? "Door open" : "Door closed",
          tone: doorOpen && isActive ? "warn" : undefined,
          entity: this._config.door_entity,
        }
      : undefined;
    const hasControls = this._hasControls();

    return html`
      <ha-card class="tappable" @click=${() => this._onCardTap()}>
        ${renderHeader(this, {
          icon: this._config.icon ?? this._defaultIcon(name),
          accent,
          name,
          nameEntity: this._config.status_entity,
          sub: programText,
          pill: isRunning ? { ...meta, color: accent } : meta,
          chevron: hasControls,
        })}
        ${isActive
          ? renderProgress({
              label: phaseLabel,
              value: hasRemaining ? `${formatMinutes(remaining)} left` : undefined,
              percent,
              color: progressColor,
            })
          : nothing}
        ${renderTiles(this, (this._config.tiles ?? []).map((tile) => tileFromEntity(this.hass, tile)))}
        ${renderChips(this, [doorChip, ...this._extraChips()])}
        ${this._renderExtraRows()}
        ${this._renderDialog(
          name,
          [
            meta.label,
            isActive && hasRemaining ? `${formatMinutes(remaining)} left` : doorOpen ? "door open" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          isActive,
          statusKey === "pause" || this._entityState(this._config.pause_entity)?.state === "on",
        )}
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return cycleCardStyles;
  }
}
