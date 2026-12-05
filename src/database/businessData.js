export const BUSINESSES = Object.freeze([
  {
    locationId: 2,
    name: "Sari-Sari Store",
    operatingHours: "05:00-21:00",
    intervals: [{ startMinute: 300, endMinute: 1260 }],
    actionTypes: ["BUY_ITEM", "SELL_ITEM"],
  },
  {
    locationId: 6,
    name: "Public Market",
    operatingHours: "05:00-17:00",
    intervals: [{ startMinute: 300, endMinute: 1020 }],
    actionTypes: ["WORK"],
  },
  {
    locationId: 7,
    name: "Carinderia",
    operatingHours: "06:00-09:00, 11:00-14:00, 17:00-21:00",
    intervals: [
      { startMinute: 360, endMinute: 540 },
      { startMinute: 660, endMinute: 840 },
      { startMinute: 1020, endMinute: 1260 },
    ],
    actionTypes: ["WORK"],
  },
  {
    locationId: 8,
    name: "Rice Farm",
    operatingHours: "06:00-18:00",
    intervals: [{ startMinute: 360, endMinute: 1080 }],
    actionTypes: ["WORK"],
  },
  {
    locationId: 9,
    name: "Transport Terminal",
    operatingHours: "05:00-21:00",
    intervals: [{ startMinute: 300, endMinute: 1260 }],
    actionTypes: ["WORK"],
  },
  {
    locationId: 10,
    name: "Barangay Health Center",
    operatingHours: "08:00-17:00",
    intervals: [{ startMinute: 480, endMinute: 1020 }],
    actionTypes: ["MEDICAL_TREATMENT"],
  },
  {
    locationId: 14,
    name: "Internet Café",
    operatingHours: "09:00-21:00",
    intervals: [{ startMinute: 540, endMinute: 1260 }],
    actionTypes: [],
  },
  {
    locationId: 15,
    name: "Boarding House",
    operatingHours: "Open 24 hours",
    intervals: [{ startMinute: 0, endMinute: 1440 }],
    actionTypes: ["SLEEP"],
  },
]);

export function getBusinessAtLocation(locationId) {
  return BUSINESSES.find((business) => business.locationId === locationId) ?? null;
}

export function isBusinessOpenAt(locationId, minutes) {
  const business = getBusinessAtLocation(locationId);
  if (!business) return true;
  return business.intervals.some((interval) =>
    minutes >= interval.startMinute && minutes < interval.endMinute);
}

export function isBusinessActionAvailable(locationId, actionType, minutes, durationMinutes = 0) {
  const business = getBusinessAtLocation(locationId);
  if (!business || !business.actionTypes.includes(actionType)) return true;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 0) return false;
  return business.intervals.some((interval) =>
    minutes >= interval.startMinute &&
    minutes < interval.endMinute &&
    (durationMinutes === 0 || minutes + durationMinutes <= interval.endMinute));
}

export function getBusinessStatus(locationId, minutes) {
  const business = getBusinessAtLocation(locationId);
  if (!business) return null;
  const isOpen = isBusinessOpenAt(locationId, minutes);
  return {
    ...business,
    isOpen,
    status: isOpen ? "Open" : "Closed",
  };
}
