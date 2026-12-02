import { css, html } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";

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

/** Renders a thin progress bar; `percent` is clamped to 0-100. */
export function renderProgressBar(percent: number, color: string): TemplateResult {
  const pct = Math.max(0, Math.min(100, percent));
  return html`
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(pct)}>
      <div class="progress-fill" style="width: ${pct}%; background: ${color}"></div>
    </div>
  `;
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
    padding: 20px;
    border-radius: 20px;
    background: var(--card-background-color, #1c1c1c);
    color: var(--primary-text-color);
    display: flex;
    flex-direction: column;
    gap: 12px;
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
    font-size: 1.15em;
    font-weight: 600;
  }
  .dialog-sub {
    font-size: 0.85em;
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
  .dialog-close:hover,
  .step-btn:hover {
    background: var(--divider-color);
  }
  .stepper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-radius: 14px;
    background: var(--secondary-background-color);
  }
  .stepper-label {
    font-size: 0.8em;
    color: var(--secondary-text-color);
  }
  .stepper-value {
    font-size: 1.6em;
    font-weight: 600;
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
    font-weight: 600;
    cursor: pointer;
    background: var(--secondary-background-color);
    color: var(--primary-text-color);
  }
  .dialog-btn.primary {
    background: var(--primary-color, #03a9f4);
    color: var(--text-primary-color, #fff);
  }
  .progress {
    height: 6px;
    border-radius: 999px;
    background: var(--secondary-background-color);
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.6s ease;
  }
`;
