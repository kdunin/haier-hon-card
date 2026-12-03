import { css, html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import type { HomeAssistant } from "custom-card-helpers";

import type { HonSelectConfig, HonToggleConfig } from "../types";
import { buildSelectChoices } from "./format";

/** Calls `<domain>.toggle` for any HA entity (switch, fan, lock, ...). */
export function toggleEntity(hass: HomeAssistant, entityId: string): void {
  const [domain] = entityId.split(".");
  void hass.callService(domain, "toggle", { entity_id: entityId });
}

/**
 * Opens Home Assistant's built-in "more info" dialog for an entity, the same
 * popup you get from clicking an entity row anywhere else in the dashboard.
 * No-ops when `entityId` is unset so callers can wire it up unconditionally.
 */
export function fireMoreInfo(node: HTMLElement, entityId: string | undefined): void {
  if (!entityId) {
    return;
  }
  node.dispatchEvent(
    new CustomEvent("hass-more-info", {
      bubbles: true,
      composed: true,
      detail: { entityId },
    }),
  );
}

/** Steps a `number.*` entity one `step` up or down, clamped to its min/max, via `number.set_value`. */
export function stepNumber(hass: HomeAssistant, entityId: string, direction: 1 | -1): void {
  const state = hass.states[entityId];
  const current = Number(state?.state);
  if (!state || !Number.isFinite(current)) {
    return;
  }
  const step = Number(state.attributes.step ?? 1);
  const min = Number(state.attributes.min ?? -Infinity);
  const max = Number(state.attributes.max ?? Infinity);
  const next = Math.min(max, Math.max(min, current + direction * step));
  void hass.callService("number", "set_value", { entity_id: entityId, value: next });
}

/** Calls `select.select_option`. */
export function selectOption(hass: HomeAssistant, entityId: string, option: string): void {
  void hass.callService("select", "select_option", { entity_id: entityId, option });
}

/** A labelled native `<select>` for a `select.*` entity, styled as a settings-dialog field. */
function renderSelectField(
  hass: HomeAssistant,
  entityId: string,
  label: string,
  onSelect: (entityId: string, option: string) => void,
): TemplateResult | typeof nothing {
  const entityState = hass.states[entityId];
  if (!entityState) {
    return nothing;
  }
  const choices = buildSelectChoices(entityState.attributes.options ?? [], entityState.state);
  return html`
    <label class="field">
      <span class="field-label">${label}</span>
      <select @change=${(e: Event) => onSelect(entityId, (e.target as HTMLSelectElement).value)}>
        ${choices.map(
          (choice) =>
            html`<option value=${choice.value} ?selected=${choice.value === entityState.state}>${choice.label}</option>`,
        )}
      </select>
    </label>
  `;
}

/** The single program/mode picker of a climate or sensor card, labelled `label`. */
export function renderProgramSelect(
  hass: HomeAssistant,
  entityId: string | undefined,
  onSelect: (entityId: string, option: string) => void,
  label = "Program",
): TemplateResult | typeof nothing {
  return entityId ? renderSelectField(hass, entityId, label, onSelect) : nothing;
}

/** One configured select (program, spin speed, temperature, ...), labelled by its `name` or friendly_name. */
export function renderSelectRow(
  hass: HomeAssistant,
  select: HonSelectConfig,
  onSelect: (entityId: string, option: string) => void,
): TemplateResult | typeof nothing {
  const label = select.name || hass.states[select.entity]?.attributes.friendly_name || select.entity;
  return renderSelectField(hass, select.entity, label, onSelect);
}

/** Switch rows (label + on/off switch) for a list of switch/fan/lock entities; tapping a row toggles it. */
export function renderToggleChips(
  hass: HomeAssistant,
  toggles: HonToggleConfig[] | undefined,
  onToggle: (entityId: string) => void,
): TemplateResult | typeof nothing {
  const list = (toggles ?? []).filter((toggle) => hass.states[toggle.entity]);
  if (list.length === 0) {
    return nothing;
  }
  return html`
    <div class="switch-rows">
      ${list.map((toggle) => {
        const toggleState = hass.states[toggle.entity];
        const active = ["on", "unlocked", "open"].includes(toggleState.state);
        const label = toggle.name || toggleState.attributes.friendly_name || toggle.entity;
        return html`
          <button
            class="switch-row"
            role="switch"
            aria-checked=${active ? "true" : "false"}
            @click=${() => onToggle(toggle.entity)}
          >
            ${toggle.icon ? html`<ha-icon .icon=${toggle.icon}></ha-icon>` : nothing}
            <span class="switch-label">${label}</span>
            <span class="switch ${active ? "on" : ""}"><i></i></span>
          </button>
        `;
      })}
    </div>
  `;
}

/** Shared styles for the select fields and switch rows above, plus clickable titles. */
export const controlStyles: CSSResultGroup = css`
  .clickable-title {
    cursor: pointer;
  }
  .clickable-title:hover {
    text-decoration: underline;
  }
  .clickable {
    cursor: pointer;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .field-label {
    font-size: 12px;
    color: var(--secondary-text-color);
  }
  .field select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    min-height: 44px;
    padding: 0 36px 0 14px;
    border-radius: 12px;
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.25));
    appearance: none;
    -webkit-appearance: none;
    background-color: var(--secondary-background-color);
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M6 9l6 6 6-6'/></svg>");
    background-repeat: no-repeat;
    background-position: right 14px center;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 15px;
    font-weight: 500;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .field select:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 1px;
  }
  .field select option {
    background: var(--card-background-color, #1c1c1c);
    color: var(--primary-text-color);
  }
  .field-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .field-grid > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
  .switch-rows {
    display: flex;
    flex-direction: column;
  }
  .switch-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 0;
    border: none;
    border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.25));
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }
  .switch-row:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .switch-row ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
  }
  .switch-label {
    flex: 1;
    min-width: 0;
  }
  .switch {
    position: relative;
    flex: none;
    width: 42px;
    height: 24px;
    border-radius: 999px;
    background: var(--divider-color, rgba(127, 127, 127, 0.35));
    transition: background 0.2s ease;
  }
  .switch i {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--secondary-text-color);
    transition: left 0.2s ease, background 0.2s ease;
  }
  .switch.on {
    background: var(--primary-color, #03a9f4);
  }
  .switch.on i {
    left: 21px;
    background: var(--text-primary-color, #fff);
  }
`;
