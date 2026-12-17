import type { PublishScheduleConfig } from "@writer/contracts";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseSlotMinutes(slot: string): number {
  const [hStr, mStr] = slot.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (
    !Number.isFinite(h) ||
    !Number.isFinite(m) ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59
  ) {
    return -1;
  }
  return h * 60 + m;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map((v) => Number.parseInt(v, 10));
  const date = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function normalizeDailySlots(slots: string[]): string[] {
  const valid = new Map<number, string>();
  for (const raw of slots) {
    const trimmed = raw.trim();
    const mins = parseSlotMinutes(trimmed);
    if (mins >= 0) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      valid.set(mins, `${pad2(h)}:${pad2(m)}`);
    }
  }
  const sorted = [...valid.entries()]
    .sort((a, b) => a[0] - b[0])
    .map((entry) => entry[1]);
  return sorted.length > 0 ? sorted : ["08:00", "20:00"];
}

export function buildScheduleTimestamps(
  count: number,
  config: PublishScheduleConfig
): Array<string | undefined> {
  if (config.mode !== "scheduled" || count <= 0) {
    return Array.from({ length: Math.max(0, count) }, () => undefined);
  }
  const slots = normalizeDailySlots(config.dailySlots);
  const result: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const dayOffset = Math.floor(index / slots.length);
    const slot = slots[index % slots.length]!;
    const dateStr = addDaysToIsoDate(config.startDate, dayOffset);
    result.push(`${dateStr} ${slot}`);
  }
  return result;
}
