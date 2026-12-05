export const WORK_SESSION_MINUTES = 120;
export const WORK_ENERGY_COST = 20;
export const MAX_WORK_SESSIONS_PER_DAY = 4;
export const WORKDAY_START_MINUTES = 6 * 60;
export const WORKDAY_END_MINUTES = 18 * 60;

export const jobs = [
  { id: 1, name: "Market Helper", locationId: 6, wagePesos: 120 },
  { id: 2, name: "Carinderia Assistant", locationId: 7, wagePesos: 100 },
  { id: 3, name: "Farm Worker", locationId: 8, wagePesos: 150 },
  { id: 4, name: "Tricycle Assistant", locationId: 9, wagePesos: 100 },
];

export const jobRequirements = jobs.map((job) => ({
  jobId: job.id,
  minimumEnergy: WORK_ENERGY_COST,
  maxSessionsPerDay: MAX_WORK_SESSIONS_PER_DAY,
  shiftStartMinute: WORKDAY_START_MINUTES,
  shiftEndMinute: WORKDAY_END_MINUTES,
}));
