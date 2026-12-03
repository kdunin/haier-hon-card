import type { StatusMeta } from "./types";

/**
 * Maps the "Machine Status" sensor's raw state (pyhOn's `washing_modes` values,
 * see custom_components/hon/translations/en.json in the haier_hon integration)
 * to a display label and the tone of the header's status pill.
 */
export const STATUS_META: Record<string, StatusMeta> = {
  ready: { label: "Ready", tone: "ok" },
  running: { label: "Running", tone: "info" },
  pause: { label: "Paused", tone: "warn" },
  scheduled: { label: "Scheduled", tone: "warn" },
  error: { label: "Error", tone: "error" },
  ending: { label: "Stopping cycle…", tone: "warn" },
  test: { label: "Test", tone: "idle" },
};

export const DEFAULT_STATUS_META: StatusMeta = {
  label: "Unavailable",
  tone: "idle",
};

export const UNAVAILABLE_STATES = ["unavailable", "unknown", ""];
