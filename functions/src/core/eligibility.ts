import { Timestamp } from "firebase-admin/firestore";
import { DateTime } from "luxon";

function calendarDate(value: unknown): DateTime | null {
  if (typeof value === "string") {
    const parsed = DateTime.fromISO(value, { zone: "UTC" });
    return parsed.isValid ? parsed.startOf("day") : null;
  }
  if (value instanceof Timestamp) {
    // Profile dates are stored as midnight UTC from a date-only input. Keep
    // that calendar date instead of shifting it across the local time zone.
    return DateTime.fromMillis(value.toMillis(), { zone: "UTC" }).startOf("day");
  }
  return null;
}

export function ageInMonthsOnServiceDate(dateOfBirth: unknown, serviceStartsAt: unknown, timeZone: string): number | null {
  const birth = calendarDate(dateOfBirth);
  const service = serviceStartsAt instanceof Timestamp
    ? DateTime.fromMillis(serviceStartsAt.toMillis(), { zone: timeZone }).startOf("day")
    : null;
  if (!birth || !service || !birth.isValid || !service.isValid || service < birth) return null;
  let months = (service.year - birth.year) * 12 + service.month - birth.month;
  if (service.day < birth.day) months -= 1;
  return months;
}
