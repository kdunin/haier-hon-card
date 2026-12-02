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
