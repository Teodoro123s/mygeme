export const WORLD_PERIODS = Object.freeze([
  { id: "morning", label: "Morning", startMinute: 300, endMinute: 720 },
  { id: "afternoon", label: "Afternoon", startMinute: 720, endMinute: 1020 },
  { id: "evening", label: "Evening", startMinute: 1020, endMinute: 1260 },
  { id: "night", label: "Night", startMinute: 1260, endMinute: 300 },
]);

export function getWorldPeriod(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) {
    throw new Error("World time must be a whole number of minutes within the current day.");
  }
  if (minutes >= 300 && minutes < 720) return "morning";
  if (minutes >= 720 && minutes < 1020) return "afternoon";
  if (minutes >= 1020 && minutes < 1260) return "evening";
  return "night";
}

export function getWorldPeriodLabel(minutes) {
  const period = getWorldPeriod(minutes);
  return WORLD_PERIODS.find((entry) => entry.id === period).label;
}

export function formatClockTime(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) {
    throw new Error("Clock time must be a whole number of minutes within the current day.");
  }
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
