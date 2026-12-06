import { locations, residents } from "./worldData.js";
import { getResidentWorldStatus } from "./npcScheduleData.js";
import { getWeatherAt, WEATHER_INTERVAL_MINUTES } from "./weatherSystem.js";
import { BALANCE } from "./balanceConfig.js";

export const COMMUNITY_EVENT_WEEK_LENGTH = 7;
export const COMMUNITY_EVENT_HISTORY_LIMIT = 10000;

export const COMMUNITY_EVENT_CATALOG = Object.freeze([
  {
    id: 1,
    name: "Barangay Fiesta",
    description: "Neighbors gather at the plaza to celebrate the barangay.",
    category: "Celebration",
    locationId: 5,
    dayOfWeek: 5,
    startMinutes: 1020,
    endMinutes: 1080,
    minimumEnergy: BALANCE.communityEvents[1].minimumEnergy,
    participationRequirements: "Be at the Plaza with at least 5 energy.",
    allowedWeatherIds: ["SUNNY", "CLOUDY"],
    residentIds: [2, 3, 4, 5, 7, 9, 11, 13, 17, 18],
    activities: [{
      id: 101,
      name: "Help arrange fiesta decorations",
      description: "Spend time helping Jun prepare the plaza.",
      durationMinutes: BALANCE.communityEvents[1].durationMinutes,
      energyCost: BALANCE.communityEvents[1].energyCost,
      moneyReward: BALANCE.communityEvents[1].moneyReward,
      relationshipResidentId: 5,
    }],
  },
  {
    id: 2,
    name: "Public Market Day",
    description: "A weekly market gathering brings vendors and neighbors together.",
    category: "Market",
    locationId: 6,
    dayOfWeek: 6,
    startMinutes: 480,
    endMinutes: 720,
    minimumEnergy: BALANCE.communityEvents[2].minimumEnergy,
    participationRequirements: "Be at the Public Market with at least 8 energy.",
    allowedWeatherIds: ["SUNNY", "CLOUDY"],
    residentIds: [7],
    activities: [{
      id: 201,
      name: "Help sort the produce display",
      description: "Help Rosa organize the market stall.",
      durationMinutes: BALANCE.communityEvents[2].durationMinutes,
      energyCost: BALANCE.communityEvents[2].energyCost,
      moneyReward: BALANCE.communityEvents[2].moneyReward,
      relationshipResidentId: 7,
    }],
  },
  {
    id: 3,
    name: "Community Clean-up",
    description: "Residents tidy the plaza and keep shared spaces welcoming.",
    category: "Community",
    locationId: 5,
    dayOfWeek: 2,
    startMinutes: 600,
    endMinutes: 660,
    minimumEnergy: BALANCE.communityEvents[3].minimumEnergy,
    participationRequirements: "Be at the Plaza with at least 10 energy.",
    allowedWeatherIds: ["SUNNY", "CLOUDY"],
    residentIds: [5],
    activities: [{
      id: 301,
      name: "Join the plaza clean-up",
      description: "Help Jun tidy the shared community area.",
      durationMinutes: BALANCE.communityEvents[3].durationMinutes,
      energyCost: BALANCE.communityEvents[3].energyCost,
      moneyReward: BALANCE.communityEvents[3].moneyReward,
      relationshipResidentId: 5,
    }],
  },
  {
    id: 4,
    name: "Community Gathering",
    description: "The barangay captain and clerk share community updates at the hall.",
    category: "Social",
    locationId: 3,
    dayOfWeek: 4,
    startMinutes: 900,
    endMinutes: 1020,
    minimumEnergy: BALANCE.communityEvents[4].minimumEnergy,
    participationRequirements: "Be at the Barangay Hall with at least 3 energy.",
    allowedWeatherIds: ["SUNNY", "CLOUDY", "RAINY", "STORMY"],
    residentIds: [3, 18],
    activities: [{
      id: 401,
      name: "Help prepare the community notice board",
      description: "Help Kapitan Ramon organize the public notices.",
      durationMinutes: BALANCE.communityEvents[4].durationMinutes,
      energyCost: BALANCE.communityEvents[4].energyCost,
      moneyReward: BALANCE.communityEvents[4].moneyReward,
      relationshipResidentId: 3,
    }],
  },
  {
    id: 5,
    name: "Neighborhood Gathering",
    description: "Neighbors share stories along the residential lane.",
    category: "Neighborhood",
    locationId: 13,
    dayOfWeek: 3,
    startMinutes: 600,
    endMinutes: 720,
    minimumEnergy: BALANCE.communityEvents[5].minimumEnergy,
    participationRequirements: "Be in the Residential Area with at least 3 energy.",
    allowedWeatherIds: ["SUNNY", "CLOUDY", "RAINY", "STORMY"],
    residentIds: [13],
    activities: [{
      id: 501,
      name: "Share neighborhood news",
      description: "Spend time talking with Aling Selya.",
      durationMinutes: BALANCE.communityEvents[5].durationMinutes,
      energyCost: BALANCE.communityEvents[5].energyCost,
      moneyReward: BALANCE.communityEvents[5].moneyReward,
      relationshipResidentId: 13,
    }],
  },
]);

const eventById = new Map(COMMUNITY_EVENT_CATALOG.map((event) => [event.id, event]));
const activityById = new Map(COMMUNITY_EVENT_CATALOG.flatMap((event) =>
  event.activities.map((activity) => [activity.id, { ...activity, eventId: event.id }])));
const residentById = new Map(residents.map((resident) => [resident.id, resident]));
const locationById = new Map(locations.map((location) => [location.id, location]));

export function getCommunityEvent(eventId) {
  return eventById.get(eventId) ?? null;
}

export function getCommunityEventActivity(activityId) {
  return activityById.get(activityId) ?? null;
}

export function getEventHistoryRecord(state, eventId, occurrenceDay) {
  return state.eventHistory?.find((entry) =>
    entry.eventId === eventId && entry.occurrenceDay === occurrenceDay) ?? null;
}

function isScheduledDay(event, day) {
  return ((day - 1) % COMMUNITY_EVENT_WEEK_LENGTH) + 1 === event.dayOfWeek;
}

export function isEventWeatherAllowed(event, day, startMinutes = event.startMinutes, endMinutes = event.endMinutes) {
  for (
    let minute = Math.floor(startMinutes / WEATHER_INTERVAL_MINUTES) * WEATHER_INTERVAL_MINUTES;
    minute < endMinutes;
    minute += WEATHER_INTERVAL_MINUTES
  ) {
    const sampleMinute = Math.max(startMinutes, minute);
    if (!event.allowedWeatherIds.includes(getWeatherAt(day, sampleMinute).id)) return false;
  }
  return true;
}

export function getEventOccurrenceStatus(event, occurrenceDay, state) {
  const history = getEventHistoryRecord(state, event.id, occurrenceDay);
  if (history && ["COMPLETED", "MISSED", "CANCELLED"].includes(history.status)) {
    return history.status;
  }
  if (occurrenceDay > state.day) return "UPCOMING";
  if (occurrenceDay < state.day) return "MISSED";
  if (state.minutes < event.startMinutes) return "UPCOMING";
  if (state.minutes >= event.endMinutes) {
    return isEventWeatherAllowed(event, occurrenceDay) ? "MISSED" : "CANCELLED";
  }
  return isEventWeatherAllowed(event, occurrenceDay)
    ? "ACTIVE"
    : "CANCELLED";
}

export function getCommunityEventCalendar(state) {
  return COMMUNITY_EVENT_CATALOG.map((event) => {
    const weekday = ((state.day - 1) % COMMUNITY_EVENT_WEEK_LENGTH) + 1;
    let daysUntil = (event.dayOfWeek - weekday + COMMUNITY_EVENT_WEEK_LENGTH) %
      COMMUNITY_EVENT_WEEK_LENGTH;
    let occurrenceDay = state.day + daysUntil;
    if (occurrenceDay === state.day && state.minutes >= event.endMinutes) {
      occurrenceDay += COMMUNITY_EVENT_WEEK_LENGTH;
    }
    const history = getEventHistoryRecord(state, event.id, occurrenceDay);
    return {
      ...event,
      occurrenceDay,
      status: getEventOccurrenceStatus(event, occurrenceDay, state),
      isParticipating: Boolean(history?.isParticipating),
      locationName: locationById.get(event.locationId).name,
      residentNames: event.residentIds
        .map((residentId) => residentById.get(residentId)?.name)
        .filter(Boolean),
    };
  });
}

export function getActiveCommunityEvents(state) {
  return getCommunityEventCalendar(state).filter((event) => event.status === "ACTIVE");
}

export function getCommunityEventRoster(event, occurrenceDay, minutes) {
  if (!event || !isScheduledDay(event, occurrenceDay)) return [];
  const eventMinutes = minutes ?? event.startMinutes;
  const weather = getWeatherAt(occurrenceDay, eventMinutes).id;
  return event.residentIds.filter((residentId) => {
    const presence = getResidentWorldStatus(residentId, eventMinutes, {
      day: occurrenceDay,
      weather,
    });
    return presence &&
      presence.locationId === event.locationId &&
      presence.isAvailable &&
      !presence.isSheltering;
  });
}

function createTerminalRecord(event, occurrenceDay, status, existing = null) {
  return {
    eventId: event.id,
    occurrenceDay,
    status,
    isParticipating: false,
    joinedAtMinutes: existing?.joinedAtMinutes ?? null,
    completedAtMinutes: null,
    completedActivityIds: [],
    moneyReward: 0,
    relationshipReward: 0,
  };
}

export function settleCommunityEvents(previousState, nextState) {
  const previousTime = previousState.day * 1440 + previousState.minutes;
  const nextTime = nextState.day * 1440 + nextState.minutes;
  if (nextTime <= previousTime) return nextState;

  const eventHistory = [...(nextState.eventHistory ?? [])];
  const historyByOccurrence = new Map(eventHistory.map((entry) => [
    `${entry.eventId}:${entry.occurrenceDay}`,
    entry,
  ]));
  let changed = false;
  const firstDay = previousState.day;
  const lastDay = nextState.day;

  for (let day = firstDay; day <= lastDay; day += 1) {
    for (const event of COMMUNITY_EVENT_CATALOG) {
      if (!isScheduledDay(event, day)) continue;
      const start = day * 1440 + event.startMinutes;
      const end = day * 1440 + event.endMinutes;
      const occurrenceKey = `${event.id}:${day}`;
      const existing = historyByOccurrence.get(occurrenceKey);
      if (existing && ["COMPLETED", "MISSED", "CANCELLED"].includes(existing.status)) continue;
      if (!existing) continue;

      const weatherCancelled = start < nextTime &&
        end > previousTime &&
        !isEventWeatherAllowed(event, day);
      const expired = end > previousTime && end <= nextTime;
      if (!weatherCancelled && !expired) continue;

      const record = createTerminalRecord(event, day, weatherCancelled ? "CANCELLED" : "MISSED", existing);
      const index = eventHistory.indexOf(existing);
      eventHistory[index] = record;
      historyByOccurrence.set(occurrenceKey, record);
      changed = true;
    }
  }

  if (!changed) return nextState;
  return {
    ...nextState,
    eventHistory,
  };
}

export function validateCommunityEventHistory(state, day, minutes) {
  const history = state.eventHistory;
  if (!Array.isArray(history) || history.length > COMMUNITY_EVENT_HISTORY_LIMIT) return false;

  const now = day * 1440 + minutes;
  const seen = new Set();
  let previousOccurrence = 0;
  for (const entry of history) {
    const event = eventById.get(entry?.eventId);
    const key = `${entry?.eventId}:${entry?.occurrenceDay}`;
    const occurrenceTime = entry?.occurrenceDay * 1440;
    const joinedTime = entry?.joinedAtMinutes === null
      ? null
      : entry?.occurrenceDay * 1440 + entry?.joinedAtMinutes;
    const completedTime = entry?.completedAtMinutes === null
      ? null
      : entry?.occurrenceDay * 1440 + entry?.completedAtMinutes;
    const completedActivities = Array.isArray(entry?.completedActivityIds)
      ? entry.completedActivityIds.map((id) =>
        event?.activities.find((activity) => activity.id === id))
      : null;

    if (
      !event ||
      !Number.isInteger(entry.occurrenceDay) ||
      entry.occurrenceDay < 1 ||
      entry.occurrenceDay > day ||
      !isScheduledDay(event, entry.occurrenceDay) ||
      seen.has(key) ||
      occurrenceTime < previousOccurrence ||
      !["ACTIVE", "COMPLETED", "MISSED", "CANCELLED"].includes(entry.status) ||
      typeof entry.isParticipating !== "boolean" ||
      (entry.isParticipating && entry.status !== "ACTIVE") ||
      !Array.isArray(completedActivities) ||
      completedActivities.some((activity) => !activity) ||
      new Set(entry.completedActivityIds).size !== entry.completedActivityIds.length ||
      !Number.isSafeInteger(entry.moneyReward) ||
      entry.moneyReward < 0 ||
      !Number.isInteger(entry.relationshipReward) ||
      entry.relationshipReward < 0 ||
      entry.relationshipReward > 1
    ) return false;

    if (entry.joinedAtMinutes === null || (
      !Number.isInteger(entry.joinedAtMinutes) ||
      entry.joinedAtMinutes < event.startMinutes ||
      entry.joinedAtMinutes >= event.endMinutes ||
      joinedTime > now
    )) return false;
    if (entry.status === "ACTIVE" && (
      entry.occurrenceDay !== day ||
      minutes < event.startMinutes ||
      minutes >= event.endMinutes ||
      !isEventWeatherAllowed(event, entry.occurrenceDay)
    )) return false;
    if (entry.status === "ACTIVE" && (
      entry.joinedAtMinutes === null ||
      completedActivities.length > 0 ||
      entry.completedAtMinutes !== null ||
      entry.moneyReward !== 0 ||
      entry.relationshipReward !== 0
    )) return false;
    if (entry.status === "COMPLETED" && (
      entry.joinedAtMinutes === null ||
      completedActivities.length !== 1 ||
      entry.completedAtMinutes === null ||
      !Number.isInteger(entry.completedAtMinutes) ||
      entry.completedAtMinutes < entry.joinedAtMinutes ||
      entry.completedAtMinutes > event.endMinutes ||
      completedTime > now ||
      entry.moneyReward !== completedActivities[0].moneyReward ||
      entry.relationshipReward > Number(completedActivities[0].relationshipResidentId !== null)
    )) return false;
    if (["MISSED", "CANCELLED"].includes(entry.status) && (
      completedActivities.length > 0 ||
      entry.completedAtMinutes !== null ||
      entry.moneyReward !== 0 ||
      entry.relationshipReward !== 0
    )) return false;
    if (entry.status === "MISSED" && (
      entry.occurrenceDay > day ||
      (entry.occurrenceDay === day && minutes < event.endMinutes)
    )) return false;
    if (entry.status === "CANCELLED" && (
      entry.occurrenceDay > day ||
      !isEventWeatherAllowed(event, entry.occurrenceDay)
    )) return false;

    seen.add(key);
    previousOccurrence = occurrenceTime;
  }
  return true;
}
