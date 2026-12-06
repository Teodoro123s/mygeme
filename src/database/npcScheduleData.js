import { getBusinessAtLocation, isBusinessOpenAt } from "./businessData.js";
import { getDangerStatus, getLocationSafety } from "./dangerSystem.js";
import { connections, locations, residents } from "./worldData.js";
import { getWeatherAt } from "./weatherSystem.js";
import { getWorldPeriod } from "./worldTime.js";

const presence = (locationId, activity, isAvailable = true) => ({
  locationId,
  activity,
  isAvailable,
});

export const NPC_SCHEDULES = Object.freeze([
  {
    residentId: 1,
    periods: {
      morning: presence(2, "running the store"),
      afternoon: presence(2, "running the store"),
      evening: presence(2, "running the store"),
      night: presence(13, "at home", true),
    },
  },
  {
    residentId: 2,
    periods: {
      morning: presence(13, "at home", false),
      afternoon: presence(5, "visiting the plaza"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 3,
    periods: {
      morning: presence(3, "at the barangay hall"),
      afternoon: presence(3, "at the barangay hall"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 4,
    periods: {
      morning: presence(4, "at school"),
      afternoon: presence(4, "at school"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 5,
    periods: {
      morning: presence(5, "driving from the plaza"),
      afternoon: presence(5, "driving from the plaza"),
      evening: presence(5, "at the plaza"),
      night: presence(13, "at home", true),
    },
  },
  {
    residentId: 6,
    periods: {
      morning: presence(10, "at the health center"),
      afternoon: presence(10, "at the health center"),
      evening: presence(13, "at home", false),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 7,
    periods: {
      morning: presence(6, "at the public market"),
      afternoon: presence(6, "at the public market"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 8,
    periods: {
      morning: presence(7, "serving meals"),
      afternoon: presence(7, "serving meals"),
      evening: presence(7, "serving meals"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 9,
    periods: {
      morning: presence(8, "working in the rice fields"),
      afternoon: presence(8, "working in the rice fields"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 10,
    periods: {
      morning: presence(9, "at the terminal"),
      afternoon: presence(9, "at the terminal"),
      evening: presence(9, "at the terminal"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 11,
    periods: {
      morning: presence(11, "at the riverside"),
      afternoon: presence(11, "at the riverside"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 12,
    periods: {
      morning: presence(12, "at the church"),
      afternoon: presence(12, "at the church"),
      evening: presence(12, "at the church"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 13,
    periods: {
      morning: presence(13, "at home"),
      afternoon: presence(13, "at home"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 14,
    periods: {
      morning: presence(14, "at the internet café"),
      afternoon: presence(14, "at the internet café"),
      evening: presence(14, "at the internet café"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 15,
    periods: {
      morning: presence(15, "at the boarding house"),
      afternoon: presence(15, "at the boarding house"),
      evening: presence(15, "at the boarding house"),
      night: presence(15, "sleeping", false),
    },
  },
  {
    residentId: 16,
    periods: {
      morning: presence(4, "teaching at school"),
      afternoon: presence(4, "teaching at school"),
      evening: presence(13, "at home", false),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 17,
    periods: {
      morning: presence(4, "at school"),
      afternoon: presence(4, "at school"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
  {
    residentId: 18,
    periods: {
      morning: presence(3, "at the barangay hall"),
      afternoon: presence(3, "at the barangay hall"),
      evening: presence(5, "visiting the plaza"),
      night: presence(13, "resting", false),
    },
  },
]);

export const NPC_ENVIRONMENT_RULES = Object.freeze([
  { residentId: 1, homeLocationId: 13, shelterLocationId: 2 },
  { residentId: 2, homeLocationId: 13, shelterLocationId: 3, rainSensitive: true },
  { residentId: 3, homeLocationId: 13, shelterLocationId: 3 },
  { residentId: 4, homeLocationId: 13, shelterLocationId: 4 },
  { residentId: 5, homeLocationId: 13, shelterLocationId: 3 },
  { residentId: 6, homeLocationId: 13, shelterLocationId: 10 },
  { residentId: 7, homeLocationId: 13, shelterLocationId: 6, rainSensitive: true, outdoorWorker: true },
  { residentId: 8, homeLocationId: 13, shelterLocationId: 7 },
  { residentId: 9, homeLocationId: 13, shelterLocationId: 8, rainSensitive: true, outdoorWorker: true },
  { residentId: 10, homeLocationId: 13, shelterLocationId: 9, rainSensitive: true, outdoorWorker: true },
  { residentId: 11, homeLocationId: 13, shelterLocationId: 11, rainSensitive: true, outdoorWorker: true },
  { residentId: 12, homeLocationId: 13, shelterLocationId: 12 },
  { residentId: 13, homeLocationId: 13, shelterLocationId: 13 },
  { residentId: 14, homeLocationId: 13, shelterLocationId: 14 },
  { residentId: 15, homeLocationId: 15, shelterLocationId: 15 },
  { residentId: 16, homeLocationId: 13, shelterLocationId: 4 },
  { residentId: 17, homeLocationId: 13, shelterLocationId: 4 },
  { residentId: 18, homeLocationId: 13, shelterLocationId: 3 },
]);

export const COMMUNITY_EVENTS = Object.freeze([
  {
    id: "evening-plaza-gathering",
    name: "Evening plaza gathering",
    locationId: 5,
    startMinutes: 1020,
    endMinutes: 1260,
    residentIds: [2, 3, 4, 5, 7, 9, 11, 13, 17, 18],
    weatherIds: ["SUNNY", "CLOUDY"],
  },
]);

const environmentalRuleByResident = new Map(
  NPC_ENVIRONMENT_RULES.map((rule) => [rule.residentId, rule]),
);

const WORK_ACTIVITIES = new Set([
  "running the store",
  "at the barangay hall",
  "at school",
  "at the health center",
  "at the public market",
  "serving meals",
  "working in the rice fields",
  "at the terminal",
  "at the riverside",
  "at the church",
  "at the internet café",
  "teaching at school",
  "driving from the plaza",
]);

function hasLocationRoute(fromLocationId, toLocationId) {
  if (
    !locations.some((location) => location.id === fromLocationId) ||
    !locations.some((location) => location.id === toLocationId)
  ) return false;
  if (fromLocationId === toLocationId) return true;

  const visited = new Set([fromLocationId]);
  const pending = [fromLocationId];
  while (pending.length > 0) {
    const current = pending.shift();
    for (const [from, to] of connections) {
      const next = from === current ? to : to === current ? from : null;
      if (next === null || visited.has(next)) continue;
      if (next === toLocationId) return true;
      visited.add(next);
      pending.push(next);
    }
  }
  return false;
}

export function hasResidentRoute(fromLocationId, toLocationId) {
  return hasLocationRoute(fromLocationId, toLocationId);
}

function getCommunityEvent(residentId, locationId, minutes, weatherId) {
  return COMMUNITY_EVENTS.find((event) =>
    event.residentIds.includes(residentId) &&
    event.locationId === locationId &&
    minutes >= event.startMinutes &&
    minutes < event.endMinutes &&
    event.weatherIds.includes(weatherId)) ?? null;
}

export function getResidentSchedule(residentId, minutes) {
  const schedule = NPC_SCHEDULES.find((entry) => entry.residentId === residentId);
  if (!schedule) return null;
  const period = getWorldPeriod(minutes);
  return {
    residentId,
    period,
    ...schedule.periods[period],
  };
}

export function getResidentWorldStatus(residentId, minutes, environment = {}) {
  const schedule = getResidentSchedule(residentId, minutes);
  if (!schedule) return null;
  const resident = residents.find((entry) => entry.id === residentId);
  const rules = environmentalRuleByResident.get(residentId);
  if (!resident || !rules) return null;
  const day = environment.day ?? 1;
  const weatherId = environment.weather ?? getWeatherAt(day, minutes).id;
  const locationSafety = getLocationSafety(schedule.locationId);
  const danger = getDangerStatus(schedule.locationId, minutes, weatherId);
  const activeEncounter = environment.safety?.activeEncounter ?? environment.activeEncounter;
  const encounterAtLocation = activeEncounter?.locationId === schedule.locationId;
  const exposed = locationSafety && !locationSafety.indoor;
  const weatherShelter = exposed && (
    weatherId === "STORMY" ||
    (weatherId === "RAINY" &&
      rules.rainSensitive &&
      schedule.locationId === resident.usual_location_id)
  );
  const urgentShelter = Boolean(encounterAtLocation && exposed);
  const returnFromDanger = exposed && danger.dangerLevel === "HIGH";
  let locationId = schedule.locationId;
  let activity = schedule.activity;
  let isSheltering = false;
  let returningHome = false;
  let communityEvent = getCommunityEvent(residentId, locationId, minutes, weatherId);

  if (returnFromDanger && rules.homeLocationId !== locationId) {
    const safeDestination = hasLocationRoute(locationId, rules.homeLocationId)
      ? rules.homeLocationId
      : locationId;
    locationId = safeDestination;
    activity = "returning home from an unsafe area";
    isSheltering = safeDestination !== schedule.locationId;
    returningHome = isSheltering;
    communityEvent = null;
  } else if (weatherShelter || urgentShelter) {
    const shelterLocationId = hasLocationRoute(locationId, rules.shelterLocationId)
      ? rules.shelterLocationId
      : hasLocationRoute(locationId, rules.homeLocationId)
        ? rules.homeLocationId
        : locationId;
    locationId = shelterLocationId;
    isSheltering = true;
    activity = urgentShelter
      ? "sheltering during a nearby encounter"
      : `sheltering from ${weatherId.toLowerCase()} weather`;
    communityEvent = null;
  } else if (communityEvent) {
    activity = communityEvent.name.toLowerCase();
  }

  const business = getBusinessAtLocation(schedule.locationId);
  const businessOpen = !business || isBusinessOpenAt(schedule.locationId, minutes);
  const outdoorWorkPaused = exposed &&
    rules.outdoorWorker &&
    (weatherId === "STORMY" ||
      (weatherId === "RAINY" &&
        schedule.locationId === resident.usual_location_id));
  const isAvailable = schedule.isAvailable && businessOpen;
  const isActivityAvailable = isAvailable && !outdoorWorkPaused;
  const previousMinutes = (minutes + 1439) % 1440;
  const previousSchedule = getResidentSchedule(residentId, previousMinutes);
  const isReturningHome = schedule.period === "night" &&
    minutes >= 1260 && minutes < 1290 &&
    locationId === rules.homeLocationId &&
    previousSchedule?.locationId !== rules.homeLocationId;
  const isResting = locationId === rules.homeLocationId ||
    ["at home", "resting", "sleeping"].includes(schedule.activity);
  const environmentalState = returningHome || isReturningHome
    ? "RETURNING_HOME"
    : isSheltering
      ? "SHELTERING"
      : isResting
        ? "RESTING"
        : !isAvailable
          ? "UNAVAILABLE"
          : WORK_ACTIVITIES.has(activity)
            ? "WORKING"
            : "NORMAL";

  return {
    ...schedule,
    locationId,
    activity,
    isAvailable,
    homeLocationId: rules.homeLocationId,
    usualLocationId: resident.usual_location_id,
    shelterLocationId: rules.shelterLocationId,
    environmentalState,
    isSheltering,
    isActivityAvailable,
    communityEvent: communityEvent?.name ?? null,
  };
}
