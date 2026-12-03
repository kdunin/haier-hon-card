import { css, html, nothing } from "lit";
import type { CSSResultGroup, TemplateResult } from "lit";
import type { HomeAssistant } from "custom-card-helpers";

import type { HonSensorTileConfig } from "../types";
import { fireMoreInfo } from "./controls";
import { formatBinaryState } from "./format";

/**
 * Building blocks shared by every card: a header with a tinted icon badge, name,
 * subtitle, status pill and chevron; a progress block; a two-column tile grid; and
 * status chips. All colours come from HA theme variables with the design's hues as
 * fallbacks.
 */

/** Semantic colour of a status pill or chip. */
export type Tone = "ok" | "info" | "warn" | "error" | "idle";

/** Per-appliance accent colours for the header badge. */
export const ACCENTS = {
  washer: "var(--blue-color, #2196f3)",
  dryer: "var(--orange-color, #ff9800)",
  dishwasher: "var(--teal-color, #009688)",
  fridge: "var(--cyan-color, #00bcd4)",
  climate: "var(--light-blue-color, #03a9f4)",
  oven: "var(--deep-orange-color, #ff6f22)",
  hob: "var(--purple-color, #926bc7)",
  purifier: "var(--light-blue-color, #03a9f4)",
  hood: "var(--blue-grey-color, #607d8b)",
  unavailable: "var(--disabled-text-color, #8b96a3)",
} as const;

export interface StatusPill {
  label: string;
  tone: Tone;
  /** CSS colour overriding the tone's colour (e.g. the appliance accent while running). */
  color?: string;
}

export interface HeaderOpts {
  icon: string;
  /** CSS colour for the badge; the badge background is a tint of it. */
  accent: string;
  name: string;
  /** Entity opened by clicking the name (more-info). */
  nameEntity?: string;
  sub?: string;
  pill?: StatusPill;
  /** Shows a chevron, hinting that tapping the card opens its settings dialog. */
  chevron?: boolean;
}

export function renderHeader(host: HTMLElement, opts: HeaderOpts): TemplateResult {
  return html`
    <div class="head" title=${opts.name}>
      <div class="badge" style="--hon-accent: ${opts.accent}">
        <ha-icon .icon=${opts.icon}></ha-icon>
      </div>
      <div class="head-text">
        <div
          class="name ${opts.nameEntity ? "clickable-title" : ""}"
          @click=${(e: Event) => {
            if (opts.nameEntity) {
              e.stopPropagation();
              fireMoreInfo(host, opts.nameEntity);
            }
          }}
        >
          ${opts.name}
        </div>
        ${opts.sub ? html`<div class="sub">${opts.sub}</div>` : nothing}
      </div>
      ${opts.pill
        ? html`<span
            class="pill tone-${opts.pill.tone}"
            style=${opts.pill.color ? `--hon-tone: ${opts.pill.color}` : ""}
            >${opts.pill.label}</span
          >`
        : nothing}
      ${opts.chevron ? html`<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>` : nothing}
    </div>
  `;
}

/**
 * A label on the left, a bold value on the right and, when `percent` is known, a bar
 * under them (e.g. "Rinse" / "42 min left", or "Heating to 180 °C" / "112 °C").
 */
export function renderProgress(opts: {
  label: string;
  value?: string;
  percent?: number;
  color: string;
}): TemplateResult {
  const pct = opts.percent === undefined ? undefined : Math.max(0, Math.min(100, opts.percent));
  return html`
    <div class="prog">
      <div class="prog-head">
        <span>${opts.label}</span>
        ${opts.value ? html`<b>${opts.value}</b>` : nothing}
      </div>
      ${pct === undefined
        ? nothing
        : html`
            <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(pct)}>
              <div class="bar-fill" style="width: ${pct}%; background: ${opts.color}"></div>
            </div>
          `}
    </div>
  `;
}

export interface TileSpec {
  label: string;
  value: string;
  unit?: string;
  /** Opened in more-info when the tile is clicked. */
  entity?: string;
  /** Dims the tile (e.g. a hob zone that isn't cooking). */
  idle?: boolean;
  /** Small icons shown next to the label (e.g. a hob zone's still-hot flag). */
  flags?: { icon: string; title: string; tone: Tone }[];
  /** Secondary line under the value. */
  detail?: string;
}

const isNumeric = (value: string) => value.trim() !== "" && Number.isFinite(Number(value));

function renderTile(host: HTMLElement, tile: TileSpec): TemplateResult {
  return html`
    <div
      class="tile ${tile.entity ? "clickable" : ""} ${tile.idle ? "idle" : ""}"
      title=${tile.label}
      @click=${(e: Event) => {
        if (tile.entity) {
          e.stopPropagation();
          fireMoreInfo(host, tile.entity);
        }
      }}
    >
      <div class="tile-label">
        <span>${tile.label}</span>
        ${tile.flags?.length
          ? html`<span class="tile-flags">
              ${tile.flags.map(
                (flag) => html`<ha-icon class="tone-${flag.tone}" .icon=${flag.icon} title=${flag.title}></ha-icon>`,
              )}
            </span>`
          : nothing}
      </div>
      <div class="tile-value ${isNumeric(tile.value) ? "big" : ""}">
        ${tile.value}${tile.unit ? html`<span class="unit">${tile.unit}</span>` : nothing}
      </div>
      ${tile.detail ? html`<div class="tile-detail">${tile.detail}</div>` : nothing}
    </div>
  `;
}

/** A two-column grid of tiles; `dense` fits four narrower tiles per row (hob zones). */
export function renderTiles(
  host: HTMLElement,
  tiles: (TileSpec | undefined)[],
  dense = false,
): TemplateResult | typeof nothing {
  const list = tiles.filter((tile): tile is TileSpec => Boolean(tile));
  if (list.length === 0) {
    return nothing;
  }
  return html`<div class="tiles ${dense ? "dense" : ""}">${list.map((tile) => renderTile(host, tile))}</div>`;
}

/** Turns a configured tile entity into a tile, or undefined when the entity doesn't exist. */
export function tileFromEntity(hass: HomeAssistant, tile: HonSensorTileConfig): TileSpec | undefined {
  const tileState = hass.states[tile.entity];
  if (!tileState) {
    return undefined;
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
  return { label, value, unit, entity: tile.entity };
}

export interface ChipSpec {
  label: string;
  tone?: Tone;
  icon?: string;
  /** Opened in more-info when the chip is clicked. Chips never change state themselves. */
  entity?: string;
}

/** A row of read-only status chips (door, salt, still hot, ...). */
export function renderChips(host: HTMLElement, chips: (ChipSpec | undefined)[]): TemplateResult | typeof nothing {
  const list = chips.filter((chip): chip is ChipSpec => Boolean(chip));
  if (list.length === 0) {
    return nothing;
  }
  return html`
    <div class="chips">
      ${list.map(
        (chip) => html`
          <span
            class="status-chip ${chip.tone ? `tone-${chip.tone}` : ""} ${chip.entity ? "clickable" : ""}"
            @click=${(e: Event) => {
              if (chip.entity) {
                e.stopPropagation();
                fireMoreInfo(host, chip.entity);
              }
            }}
          >
            ${chip.icon ? html`<ha-icon .icon=${chip.icon}></ha-icon>` : nothing}${chip.label}
          </span>
        `,
      )}
    </div>
  `;
}

export const cardStyles: CSSResultGroup = css`
  ha-card {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  ha-card.tappable {
    cursor: pointer;
  }
  .tone-ok {
    --hon-tone: var(--success-color, #4caf50);
  }
  .tone-info {
    --hon-tone: var(--info-color, #039be5);
  }
  .tone-warn {
    --hon-tone: var(--warning-color, #ff9800);
  }
  .tone-error {
    --hon-tone: var(--error-color, #db4437);
  }
  .tone-idle {
    --hon-tone: var(--secondary-text-color, #8b96a3);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .badge {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--hon-accent);
    background: var(--secondary-background-color);
    background: color-mix(in srgb, var(--hon-accent) 20%, transparent);
    --mdc-icon-size: 24px;
  }
  .head-text {
    flex: 1;
    min-width: 0;
  }
  .name {
    font-size: 16px;
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    margin-top: 2px;
    font-size: 13px;
    color: var(--secondary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill,
  .status-chip[class*="tone-"] {
    color: var(--hon-tone);
    background: var(--secondary-background-color);
    background: color-mix(in srgb, var(--hon-tone) 18%, transparent);
  }
  .pill {
    flex: none;
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .chev {
    flex: none;
    margin: 0 -4px 0 -6px;
    --mdc-icon-size: 20px;
    color: var(--secondary-text-color);
  }
  .prog {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .prog-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    font-size: 13px;
    color: var(--secondary-text-color);
  }
  .prog-head b {
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--primary-text-color);
    white-space: nowrap;
  }
  .bar {
    height: 8px;
    border-radius: 999px;
    background: var(--secondary-background-color);
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.6s ease;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .tiles.dense {
    grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
    gap: 8px;
  }
  .tile {
    min-width: 0;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--secondary-background-color);
  }
  .tiles.dense .tile {
    padding: 10px 12px;
  }
  .tile.idle {
    opacity: 0.55;
  }
  .tile-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font-size: 12px;
    color: var(--secondary-text-color);
  }
  .tile-label > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tile-flags {
    display: flex;
    gap: 2px;
    --mdc-icon-size: 14px;
  }
  .tile-flags ha-icon {
    color: var(--hon-tone);
  }
  .tile-value {
    margin-top: 4px;
    font-size: 18px;
    font-weight: 600;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tile-value.big {
    font-size: 24px;
    letter-spacing: -0.01em;
  }
  .tile-value .unit {
    margin-left: 2px;
    font-size: 13px;
    font-weight: 500;
    color: var(--secondary-text-color);
  }
  .tile-detail {
    margin-top: 2px;
    font-size: 12px;
    color: var(--secondary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .status-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    box-sizing: border-box;
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    background: var(--secondary-background-color);
    color: var(--secondary-text-color);
    --mdc-icon-size: 16px;
  }
  .not-found {
    color: var(--error-color);
  }
`;
