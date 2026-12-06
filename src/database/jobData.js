import { BALANCE } from "./balanceConfig.js";

export const WORK_SESSION_MINUTES = BALANCE.employment.sessionMinutes;
export const WORK_ENERGY_COST = BALANCE.employment.energyCost;
export const MAX_WORK_SESSIONS_PER_DAY = BALANCE.employment.maxSessionsPerDay;
export const WORKDAY_START_MINUTES = BALANCE.employment.shiftStartMinutes;
export const WORKDAY_END_MINUTES = BALANCE.employment.shiftEndMinutes;

export const jobs = [
  { id: 1, name: "Market Helper", locationId: 6, wagePesos: BALANCE.employment.wagesPesos[1] },
  { id: 2, name: "Carinderia Assistant", locationId: 7, wagePesos: BALANCE.employment.wagesPesos[2] },
  { id: 3, name: "Farm Worker", locationId: 8, wagePesos: BALANCE.employment.wagesPesos[3] },
  { id: 4, name: "Tricycle Assistant", locationId: 9, wagePesos: BALANCE.employment.wagesPesos[4] },
];

export const jobRequirements = jobs.map((job) => ({
  jobId: job.id,
  minimumEnergy: WORK_ENERGY_COST,
  maxSessionsPerDay: MAX_WORK_SESSIONS_PER_DAY,
  shiftStartMinute: WORKDAY_START_MINUTES,
  shiftEndMinute: WORKDAY_END_MINUTES,
}));
