import { css, html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import type { HomeAssistant } from "custom-card-helpers";

import type { HonNumberConfig } from "../types";
import { stepNumber } from "./controls";

/**
 * Renders a modal settings dialog inside the card's own shadow root. Cards stay
 * compact (status only) and open this on tap for program/temperature/start-stop
 * controls. Clicking the backdrop or the close button calls `onClose`.
 */
export function renderDialog(opts: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  content: TemplateResult;
}): TemplateResult {
  return html`
    <div class="dialog-backdrop" @click=${opts.onClose}>
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-label=${opts.title}
        @click=${(e: Event) => e.stopPropagation()}
      >
        <div class="dialog-head">
          <div class="dialog-title">
            <div class="dialog-name">${opts.title}</div>
            ${opts.subtitle ? html`<div class="dialog-sub">${opts.subtitle}</div>` : ""}
          </div>
          <button class="dialog-close" aria-label="Close" @click=${opts.onClose}>
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>
        ${opts.content}
      </div>
    </div>
  `;
}

/** Renders a labelled stepper (e.g. target temperature) for dialog content. */
export function renderStepper(opts: {
  label: string;
  value: string;
  onLower: () => void;
  onRaise: () => void;
}): TemplateResult {
  return html`
    <div class="stepper">
      <div>
        <div class="stepper-label">${opts.label}</div>
        <div class="stepper-value">${opts.value}</div>
      </div>
      <div class="stepper-buttons">
        <button class="step-btn" aria-label="Lower ${opts.label}" @click=${opts.onLower}>
          <ha-icon icon="mdi:minus"></ha-icon>
        </button>
        <button class="step-btn" aria-label="Raise ${opts.label}" @click=${opts.onRaise}>
          <ha-icon icon="mdi:plus"></ha-icon>
        </button>
      </div>
    </div>
  `;
}

/** One +/- stepper per configured `number.*` entity, honouring its min/max/step. */
export function renderNumberSteppers(
  hass: HomeAssistant,
  numbers: HonNumberConfig[] | undefined,
): (TemplateResult | typeof nothing)[] {
  return (numbers ?? []).map((n) => {
    const numberState = hass.states[n.entity];
    if (!numberState) {
      return nothing;
    }
    const unit = numberState.attributes.unit_of_measurement ?? "";
    return renderStepper({
      label: n.name || numberState.attributes.friendly_name || n.entity,
      value: `${numberState.state}${unit ? ` ${unit}` : ""}`,
      onLower: () => stepNumber(hass, n.entity, -1),
      onRaise: () => stepNumber(hass, n.entity, 1),
    });
  });
}

/** An uppercase section heading ("Program", "Options", ...). */
export function renderSection(label: string): TemplateResult {
  return html`<div class="dialog-sec">${label}</div>`;
}

export interface DialogAction {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

/** A row of equal-width action buttons (Start / Pause / Stop). */
export function renderActions(actions: DialogAction[]): TemplateResult | typeof nothing {
  if (actions.length === 0) {
    return nothing;
  }
  return html`
    <div class="dialog-actions">
      ${actions.map(
        (action) =>
          html`<button class="dialog-btn ${action.primary ? "primary" : ""}" @click=${action.onClick}>
            ${action.label}
          </button>`,
      )}
    </div>
  `;
}

/** A short explanatory note at the bottom of a dialog. */
export function renderNote(text: string): TemplateResult {
  return html`<p class="dialog-note">${text}</p>`;
}

export const dialogStyles: CSSResultGroup = css`
  .dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .dialog {
    width: 100%;
    max-width: 420px;
    max-height: 90vh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 22px;
    border-radius: 24px;
    cursor: default;
    background: var(--card-background-color, #1c1c1c);
    color: var(--primary-text-color);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .dialog-head {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .dialog-title {
    flex: 1;
    min-width: 0;
  }
  .dialog-name {
    font-size: 18px;
    font-weight: 600;
  }
  .dialog-sub {
    margin-top: 2px;
    font-size: 13px;
    color: var(--secondary-text-color);
  }
  .dialog-sec {
    margin-top: 4px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--secondary-text-color);
  }
  .dialog-note {
    margin: 0;
    font-size: 12px;
    line-height: 1.45;
    color: var(--secondary-text-color);
  }
  .dialog-close,
  .step-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    border: none;
    background: var(--secondary-background-color);
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .dialog-close,
  .step-btn {
    background: color-mix(in srgb, var(--primary-text-color) 10%, transparent);
  }
  .dialog-close:hover,
  .step-btn:hover {
    background: var(--divider-color);
    background: color-mix(in srgb, var(--primary-text-color) 16%, transparent);
  }
  .stepper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--secondary-background-color);
  }
  .stepper-label {
    font-size: 12px;
    color: var(--secondary-text-color);
  }
  .stepper-value {
    font-size: 28px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .stepper-buttons {
    display: flex;
    gap: 8px;
  }
  .dialog-actions {
    display: flex;
    gap: 10px;
    margin-top: 4px;
  }
  .dialog-btn {
    flex: 1;
    min-height: 48px;
    border-radius: 12px;
    border: none;
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    background: var(--secondary-background-color);
    color: var(--primary-text-color);
  }
  .dialog-btn.primary {
    background: var(--primary-color, #03a9f4);
    color: var(--text-primary-color, #fff);
  }
`;
