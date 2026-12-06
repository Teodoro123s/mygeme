export const WEATHER_INTERVAL_MINUTES = 360;

export const WEATHER_CONDITIONS = Object.freeze([
  {
    id: "SUNNY",
    displayName: "Sunny",
    description: "Dry weather with clear skies. Outdoor activities are available.",
    visualEffects: "Bright, dry-weather colors; lighting still follows the in-game time.",
  },
  {
    id: "CLOUDY",
    displayName: "Cloudy",
    description: "Cloud cover softens the light without restricting activities.",
    visualEffects: "Soft cloud cover and slightly muted colors.",
  },
  {
    id: "RAINY",
    displayName: "Rainy",
    description: "Steady rain makes Rice Farm field work temporarily unavailable.",
    visualEffects: "Rainfall, wet ground, and subdued colors.",
  },
  {
    id: "STORMY",
    displayName: "Stormy",
    description: "Heavy rain pauses exposed Rice Farm work; indoor services remain available.",
    visualEffects: "Heavy rainfall, wet ground, and occasional lightning.",
  },
]);

const WEATHER_ACTIVITIES = Object.freeze([
  {
    actionType: "WORK",
    locationId: 6,
    activity: "Public Market work",
    indoor: false,
  },
  {
    actionType: "WORK",
    locationId: 7,
    activity: "Carinderia work",
    indoor: true,
  },
  {
    actionType: "WORK",
    locationId: 8,
    activity: "Rice Farm field work",
    indoor: false,
  },
  {
    actionType: "MEDICAL_TREATMENT",
    locationId: 10,
    activity: "Health Center treatment",
    indoor: true,
  },
  {
    actionType: "FISH",
    locationId: 11,
    activity: "Riverside fishing",
    indoor: false,
  },
]);

const RESTRICTED_WEATHER = new Set(["RAINY", "STORMY"]);
const WEATHER_ACTIVITY_RESTRICTIONS = new Map([
  ["WORK:8", "Rice Farm field work is paused during rain and storms."],
  ["FISH:11", "Fishing is paused during rain and storms."],
]);

export function getWeatherById(weatherId) {
  return WEATHER_CONDITIONS.find((condition) => condition.id === weatherId) ?? null;
}

export function getWeatherAt(day, minutes) {
  if (!Number.isInteger(day) || day < 1 ||
      !Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) {
    throw new Error("Weather requires a valid in-game day and clock time.");
  }
  const interval = Math.floor(minutes / WEATHER_INTERVAL_MINUTES);
  const weatherIndex = ((day + interval - 2) % WEATHER_CONDITIONS.length +
    WEATHER_CONDITIONS.length) % WEATHER_CONDITIONS.length;
  return WEATHER_CONDITIONS[weatherIndex];
}

export function getNextWeatherChange(day, minutes) {
  if (!Number.isInteger(day) || day < 1 ||
      !Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) {
    throw new Error("Weather requires a valid in-game day and clock time.");
  }
  const nextInterval = Math.floor(minutes / WEATHER_INTERVAL_MINUTES) + 1;
  return {
    day: day + Math.floor(nextInterval / (1440 / WEATHER_INTERVAL_MINUTES)),
    minutes: (nextInterval * WEATHER_INTERVAL_MINUTES) % 1440,
  };
}

export function getWeatherActivityAvailability(actionType, locationId, weatherId) {
  const activity = WEATHER_ACTIVITIES.find((entry) =>
    entry.actionType === actionType && entry.locationId === locationId);
  if (!activity) return null;

  const restriction = WEATHER_ACTIVITY_RESTRICTIONS.get(`${actionType}:${locationId}`);
  const isAvailable = !(
    restriction &&
    RESTRICTED_WEATHER.has(weatherId)
  );
  return {
    ...activity,
    isAvailable,
    reason: isAvailable
      ? activity.indoor
        ? "Weather does not restrict this covered activity."
        : "Weather does not restrict this outdoor activity."
      : restriction,
  };
}

export function listWeatherActivities(weatherId) {
  return WEATHER_ACTIVITIES.map((activity) =>
    getWeatherActivityAvailability(activity.actionType, activity.locationId, weatherId));
}
