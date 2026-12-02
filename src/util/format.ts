/**
 * Formats the "Remaining Time" sensor's raw value (minutes, as reported by
 * pyhOn's remainingTimeMM key) as a short human string, e.g. "1 h 23 min".
 */
export function formatMinutes(value: string | number): string {
  const minutes = typeof value === "string" ? Number.parseInt(value, 10) : value;
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "Done";
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) {
    return `${mins} min`;
  }
  if (mins === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${mins} min`;
}

/** Program sensor values that mean "nothing selected", so no program row is shown. */
export function isNoProgram(value: string | undefined): boolean {
  return ["", "no program", "no_program", "none", "unknown", "unavailable"].includes((value ?? "").toLowerCase());
}

/**
 * Human label for a binary_sensor state. Lock-class sensors are inverted in Home Assistant
 * (on = unlocked), so a raw "on" would read as locked.
 */
export function formatBinaryState(state: string, deviceClass?: string): string {
  if (state !== "on" && state !== "off") {
    return state === "unavailable" || state === "unknown" ? "–" : state;
  }
  const on = state === "on";
  switch (deviceClass) {
    case "lock":
      return on ? "Unlocked" : "Locked";
    case "door":
    case "window":
    case "opening":
    case "garage_door":
      return on ? "Open" : "Closed";
    case "motion":
    case "occupancy":
      return on ? "Detected" : "Clear";
    case "problem":
      return on ? "Problem" : "OK";
    default:
      return on ? "On" : "Off";
  }
}

/**
 * Readable label for a select option. Values that already look written for people
 * ("Air Fry", "Convection + Fan") are kept; raw keys (`bottom_heating_fan`,
 * `iot_precitaste_apple_pie`) lose the underscores and `iot_` prefix and get a capital.
 */
export function formatOptionLabel(option: string): string {
  if (/[A-Z\s]/.test(option)) {
    return option;
  }
  const words = option.replace(/^iot_/, "").replace(/_+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface SelectChoice {
  /** The exact option value to send to Home Assistant. */
  value: string;
  label: string;
}

/**
 * Turns a select's raw option list into sorted, de-duplicated choices. The hOn integration
 * often lists the same program twice ("Air Fry" and `air_fry`); only one is kept, preferring
 * the currently selected value, then the one already written for people.
 */
export function buildSelectChoices(options: string[], current?: string): SelectChoice[] {
  const key = (option: string) => option.toLowerCase().replace(/[^a-z0-9]/g, "");
  const picked = new Map<string, string>();
  for (const option of options) {
    const k = key(option);
    const existing = picked.get(k);
    if (existing === undefined) {
      picked.set(k, option);
    } else if (existing !== current && (option === current || formatOptionLabel(existing) !== existing)) {
      // Prefer the current value; otherwise prefer an option that is already human-readable.
      if (option === current || formatOptionLabel(option) === option) {
        picked.set(k, option);
      }
    }
  }
  return [...picked.values()]
    .map((value) => ({ value, label: formatOptionLabel(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
