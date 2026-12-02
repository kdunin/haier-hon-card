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

/**
 * Renders a `select.*` entity's current option plus its full option list as a
 * native `<select>`, so program/mode pickers don't need to reinvent one.
 */
export function renderProgramSelect(
  hass: HomeAssistant,
  entityId: string | undefined,
  onSelect: (entityId: string, option: string) => void,
): TemplateResult | typeof nothing {
  const entityState = entityId ? hass.states[entityId] : undefined;
  if (!entityId || !entityState) {
    return nothing;
  }
  const choices = buildSelectChoices(entityState.attributes.options ?? [], entityState.state);
  return html`
    <div class="row program">
      <ha-icon icon="mdi:tune"></ha-icon>
      <select @change=${(e: Event) => onSelect(entityId, (e.target as HTMLSelectElement).value)}>
        ${choices.map(
          (choice) =>
            html`<option value=${choice.value} ?selected=${choice.value === entityState.state}>${choice.label}</option>`,
        )}
      </select>
    </div>
  `;
}

/**
 * Renders one labeled `select.*` entity as an icon + name + `<select>` row, for cards that
 * offer several distinct config selects (program, spin speed, temperature, ...) rather than
 * the single unlabeled mode/program picker `renderProgramSelect` covers.
 */
export function renderSelectRow(
  hass: HomeAssistant,
  select: HonSelectConfig,
  onSelect: (entityId: string, option: string) => void,
): TemplateResult | typeof nothing {
  const entityState = hass.states[select.entity];
  if (!entityState) {
    return nothing;
  }
  const choices = buildSelectChoices(entityState.attributes.options ?? [], entityState.state);
  const label = select.name || entityState.attributes.friendly_name || select.entity;
  return html`
    <div class="row program">
      <ha-icon icon=${select.icon || "mdi:tune"}></ha-icon>
      <span class="select-label">${label}</span>
      <select @change=${(e: Event) => onSelect(select.entity, (e.target as HTMLSelectElement).value)}>
        ${choices.map(
          (choice) =>
            html`<option value=${choice.value} ?selected=${choice.value === entityState.state}>${choice.label}</option>`,
        )}
      </select>
    </div>
  `;
}

/** Renders a row of pill-shaped toggle buttons for a list of switch/fan/lock entities. */
export function renderToggleChips(
  hass: HomeAssistant,
  toggles: HonToggleConfig[] | undefined,
  onToggle: (entityId: string) => void,
): TemplateResult | typeof nothing {
  const list = toggles ?? [];
  if (list.length === 0) {
    return nothing;
  }
  return html`
    <div class="toggles">
      ${list.map((toggle) => {
        const toggleState = hass.states[toggle.entity];
        if (!toggleState) {
          return nothing;
        }
        const active = toggleState.state === "on";
        const label = toggle.name || toggleState.attributes.friendly_name || toggle.entity;
        return html`
          <button class="chip ${active ? "active" : ""}" title=${label} @click=${() => onToggle(toggle.entity)}>
            <ha-icon icon=${toggle.icon || "mdi:toggle-switch-outline"}></ha-icon>
            <span>${label}</span>
          </button>
        `;
      })}
    </div>
  `;
}

/** Shared styles for `renderProgramSelect` and `renderToggleChips` output. */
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
  .row.program {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .row.program ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
  }
  .row.program select {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    min-height: 44px;
    padding: 0 36px 0 14px;
    border-radius: 12px;
    border: none;
    appearance: none;
    -webkit-appearance: none;
    background-color: var(--secondary-background-color);
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24'><path fill='%23999' d='M7 10l5 5 5-5z'/></svg>");
    background-repeat: no-repeat;
    background-position: right 12px center;
    color: var(--primary-text-color);
    font: inherit;
    cursor: pointer;
  }
  .row.program select:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
  }
  .row.program select option {
    background: var(--card-background-color, #1c1c1c);
    color: var(--primary-text-color);
  }
  .select-label {
    min-width: 90px;
    color: var(--secondary-text-color);
  }
  .settings-toggle {
    align-self: flex-start;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 0;
    border: none;
    background: none;
    color: var(--secondary-text-color);
    font-size: 0.85em;
    cursor: pointer;
  }
  .settings-toggle ha-icon {
    --mdc-icon-size: 16px;
  }
  .more-settings {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 16px;
    border: none;
    background: var(--secondary-background-color);
    color: var(--secondary-text-color);
    cursor: pointer;
    font-size: 0.85em;
  }
  .chip ha-icon {
    --mdc-icon-size: 16px;
  }
  .chip.active {
    background: var(--state-active-color, #039be5);
    color: white;
  }
`;
