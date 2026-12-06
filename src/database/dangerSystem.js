import { getBusinessAtLocation, isBusinessOpenAt } from "./businessData.js";
import { getWorldPeriod } from "./worldTime.js";
import { BALANCE } from "./balanceConfig.js";

export const DANGER_LEVELS = Object.freeze(["SAFE", "LOW", "MODERATE", "HIGH"]);
export const DANGER_ENCOUNTER_DURATION_MINUTES = BALANCE.danger.encounterDurationMinutes;
export const DANGER_EXPOSURE_ENERGY_COST = BALANCE.danger.exposureEnergyCost;
export const DANGER_HISTORY_LIMIT = BALANCE.danger.historyLimit;
export const HIDE_MINUTES = BALANCE.danger.hideMinutes;
export const STOP_HIDING_MINUTES = BALANCE.danger.stopHidingMinutes;

export function createInitialSafetyState() {
  return {
    isHiding: false,
    hidingLocationId: null,
    activeEncounter: null,
    encounterHistory: [],
  };
}

const locationSafety = [
  { locationId: 1, indoor: true, safeAtNight: true, supportsHiding: true, hidingPlace: "inside your house", illuminated: false, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "SAFE" } },
  { locationId: 2, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "behind the store counter", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "LOW" } },
  { locationId: 3, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the barangay hall", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "LOW" } },
  { locationId: 4, indoor: true, safeAtNight: false, supportsHiding: false, hidingPlace: null, illuminated: false, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "MODERATE" } },
  { locationId: 5, indoor: false, safeAtNight: false, supportsHiding: true, hidingPlace: "behind the plaza notice board", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "LOW" } },
  { locationId: 6, indoor: false, safeAtNight: false, supportsHiding: true, hidingPlace: "behind the market stalls", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "MODERATE" } },
  { locationId: 7, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the carinderia", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "LOW" } },
  { locationId: 8, indoor: false, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the farm tool shed", illuminated: false, periods: { morning: "LOW", afternoon: "LOW", evening: "MODERATE", night: "HIGH" } },
  { locationId: 9, indoor: false, safeAtNight: false, supportsHiding: true, hidingPlace: "behind the terminal shelter", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "LOW" } },
  { locationId: 10, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the health center", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "MODERATE" } },
  { locationId: 11, indoor: false, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the riverside caretaker's shed", illuminated: false, periods: { morning: "LOW", afternoon: "LOW", evening: "MODERATE", night: "HIGH" } },
  { locationId: 12, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the church", illuminated: false, periods: { morning: "SAFE", afternoon: "SAFE", evening: "LOW", night: "LOW" } },
  { locationId: 13, indoor: true, safeAtNight: true, supportsHiding: false, hidingPlace: null, illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "SAFE" } },
  { locationId: 14, indoor: true, safeAtNight: false, supportsHiding: true, hidingPlace: "inside the café", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "LOW" } },
  { locationId: 15, indoor: true, safeAtNight: true, supportsHiding: true, hidingPlace: "inside the boarding house lobby", illuminated: true, periods: { morning: "SAFE", afternoon: "SAFE", evening: "SAFE", night: "SAFE" } },
];

export const NIGHT_ENCOUNTERS = Object.freeze([
  {
    type: "SUSPICIOUS_ACTIVITY",
    title: "Unfamiliar figures nearby",
    description: "You notice unfamiliar figures watching the road from a distance. They have not approached.",
  },
  {
    type: "PASSING_VEHICLE",
    title: "An unfamiliar vehicle passes",
    description: "A vehicle slows briefly, then continues toward the main road.",
  },
  {
    type: "DISTANT_ARGUMENT",
    title: "Voices from a nearby alley",
    description: "An argument carries across the road. It sounds distant; there is no sign anyone needs immediate help.",
  },
  {
    type: "STRANGE_NOISE",
    title: "A noise from the dark",
    description: "You hear a sudden noise nearby, but cannot see its source. Staying alert or moving to a lit place is sensible.",
  },
  {
    type: "RESIDENT_REQUEST",
    title: "A resident asks for directions",
    description: "A resident calls out for directions to a familiar, well-lit part of the barangay.",
  },
]);

export function getLocationSafety(locationId) {
  return locationSafety.find((entry) => entry.locationId === locationId) ?? null;
}

export function isHidingAvailableAt(locationId, minutes) {
  const safety = getLocationSafety(locationId);
  if (!safety?.supportsHiding) return false;
  const business = getBusinessAtLocation(locationId);
  return !business || isBusinessOpenAt(locationId, minutes);
}

function shiftDanger(level, amount) {
  const index = DANGER_LEVELS.indexOf(level);
  return DANGER_LEVELS[Math.max(0, Math.min(DANGER_LEVELS.length - 1, index + amount))];
}

export function getDangerStatus(locationId, minutes, weatherId, isHiding = false) {
  const safety = getLocationSafety(locationId);
  if (!safety) throw new Error("Safety information is not configured for this location.");
  const period = getWorldPeriod(minutes);
  let dangerLevel = safety.periods[period];
  if (!safety.indoor && ["RAINY", "STORMY"].includes(weatherId)) {
    dangerLevel = shiftDanger(dangerLevel, 1);
  }
  if (isHiding && safety.supportsHiding) dangerLevel = shiftDanger(dangerLevel, -1);
  return {
    ...safety,
    period,
    dangerLevel,
    safeToEnter: dangerLevel !== "HIGH",
    hidingAvailable: isHidingAvailableAt(locationId, minutes),
    hidingEffect: isHidingAvailableAt(locationId, minutes)
      ? "Hiding lowers local danger by one level while you remain concealed."
      : safety.supportsHiding
        ? "The designated indoor hiding place is not open right now."
        : "There is no designated place to hide here.",
  };
}

export function chooseNightEncounter(day, locationId) {
  const encounterIndex = (day * 3 + locationId * 7) % NIGHT_ENCOUNTERS.length;
  return NIGHT_ENCOUNTERS[encounterIndex];
}

export function appendDangerHistory(state, entry) {
  const previousId = state.safety.encounterHistory.at(-1)?.id ?? 0;
  return {
    ...state,
    safety: {
      ...state.safety,
      encounterHistory: [...state.safety.encounterHistory, {
        ...entry,
        id: previousId + 1,
      }].slice(-DANGER_HISTORY_LIMIT),
    },
  };
}
