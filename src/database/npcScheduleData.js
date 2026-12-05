import { getBusinessAtLocation, isBusinessOpenAt } from "./businessData.js";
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

export function getResidentWorldStatus(residentId, minutes) {
  const schedule = getResidentSchedule(residentId, minutes);
  if (!schedule) return null;
  const business = getBusinessAtLocation(schedule.locationId);
  return {
    ...schedule,
    isAvailable: schedule.isAvailable &&
      (!business || isBusinessOpenAt(schedule.locationId, minutes)),
  };
}
