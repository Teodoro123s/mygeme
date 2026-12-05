import { ILLNESS_TYPES } from "./medicalData.js";
import { getWeatherAt } from "./weatherSystem.js";

export const SURVIVAL_RULES = Object.freeze({
  hungerPointsPerHour: 6,
  severeHungerThreshold: 90,
  hungerDamageIntervalMinutes: 120,
  hungerDamage: 5,
  severeExhaustionThreshold: 5,
  exhaustionDamageIntervalMinutes: 120,
  exhaustionDamage: 2,
  healthWarningThreshold: 50,
  hungerWarningThreshold: 75,
  energyWarningThreshold: 25,
  investigationMinimumEnergy: 10,
  eatActionMinutes: 5,
  sleepDurationMinutes: 480,
  sleepEnergyRestore: 100,
  sleepHealthRestore: 5,
  sleepHealthRecoveryMaximumHunger: 80,
  illnessTriggerMinutes: 240,
  illnessDurationMinutes: 720,
  illnessEnergyPenalty: 2,
  illnessSleepEnergyCap: 80,
});

export const SLEEP_LOCATIONS = Object.freeze([
  { locationId: 1, costPesos: 0, label: "home" },
  { locationId: 15, costPesos: 30, label: "boarding house" },
]);

export function getSleepLocation(locationId) {
  return SLEEP_LOCATIONS.find((location) => location.locationId === locationId);
}

export const SURVIVAL_ACTIVITIES = Object.freeze({
  travel: { energyCost: 5 },
  talk: { energyCost: 1 },
  quest: { energyCost: 0 },
  dialogue: { energyCost: 1 },
  investigation: { energyCost: 4 },
  work: { energyCost: 20 },
  eat: { energyCost: 0 },
  sleep: { energyCost: 0 },
});

export function advanceSurvivalTime(state, durationMinutes, activity, { resting = false } = {}) {
  if (!Number.isInteger(durationMinutes) || durationMinutes < 0) {
    throw new Error("Survival time must be a non-negative whole number of minutes.");
  }
  const activityRules = SURVIVAL_ACTIVITIES[activity];
  if (!activityRules) throw new Error("Survival activity is not configured.");

  let hunger = state.character.hunger;
  let health = state.character.health;
  let hungerRemainder = state.survival.hungerRemainderMinutes;
  let severeHungerMinutes = state.survival.severeHungerMinutes;
  let severeExhaustionMinutes = state.survival.severeExhaustionMinutes;
  let illnessRiskMinutes = state.survival.illnessRiskMinutes;
  let illness = state.illness ? { ...state.illness } : null;
  let deathCause = state.survival.deathCause;
  let elapsedMinutes = 0;

  for (; elapsedMinutes < durationMinutes && health > 0; elapsedMinutes += 1) {
    if (illness) {
      illness.remainingMinutes -= 1;
      if (illness.remainingMinutes <= 0) illness = null;
    }

    hungerRemainder += SURVIVAL_RULES.hungerPointsPerHour;
    if (hungerRemainder >= 60) {
      hunger += Math.floor(hungerRemainder / 60);
      hungerRemainder %= 60;
    }
    hunger = Math.min(100, hunger);

    if (hunger >= SURVIVAL_RULES.severeHungerThreshold) {
      severeHungerMinutes += 1;
      if (severeHungerMinutes >= SURVIVAL_RULES.hungerDamageIntervalMinutes) {
        severeHungerMinutes -= SURVIVAL_RULES.hungerDamageIntervalMinutes;
        health = Math.max(0, health - SURVIVAL_RULES.hungerDamage);
        if (health === 0 && deathCause === null) deathCause = "severe hunger";
      }
    } else {
      severeHungerMinutes = 0;
    }

    if (!resting && state.character.energy <= SURVIVAL_RULES.severeExhaustionThreshold) {
      severeExhaustionMinutes += 1;
      if (illness) illnessRiskMinutes = 0;
      else illnessRiskMinutes += 1;
      if (severeExhaustionMinutes >= SURVIVAL_RULES.exhaustionDamageIntervalMinutes) {
        severeExhaustionMinutes -= SURVIVAL_RULES.exhaustionDamageIntervalMinutes;
        health = Math.max(0, health - SURVIVAL_RULES.exhaustionDamage);
        if (health === 0 && deathCause === null) deathCause = "severe exhaustion";
      }
      if (!illness && illnessRiskMinutes >= SURVIVAL_RULES.illnessTriggerMinutes) {
        const illnessStartMinutes = state.minutes + elapsedMinutes;
        illness = {
          ...ILLNESS_TYPES.exhaustionFever,
          startedDay: state.day + Math.floor(illnessStartMinutes / 1440),
          startedMinutes: illnessStartMinutes % 1440,
          durationMinutes: SURVIVAL_RULES.illnessDurationMinutes,
          remainingMinutes: SURVIVAL_RULES.illnessDurationMinutes,
        };
        illnessRiskMinutes = 0;
      }
    } else {
      severeExhaustionMinutes = 0;
      illnessRiskMinutes = 0;
    }
  }

  const clockTotal = state.minutes + elapsedMinutes;
  const illnessEnergyPenalty = state.illness ? SURVIVAL_RULES.illnessEnergyPenalty : 0;
  const next = {
    ...state,
    day: state.day + Math.floor(clockTotal / 1440),
    minutes: clockTotal % 1440,
    weather: getWeatherAt(
      state.day + Math.floor(clockTotal / 1440),
      clockTotal % 1440,
    ).id,
    character: {
      ...state.character,
      health,
      hunger,
      energy: Math.max(0, state.character.energy - activityRules.energyCost - illnessEnergyPenalty),
    },
    illness,
    survival: {
      hungerRemainderMinutes: hungerRemainder,
      severeHungerMinutes,
      severeExhaustionMinutes,
      illnessRiskMinutes,
      deathCause,
    },
  };
  return { state: next, elapsedMinutes, died: health === 0 };
}

export function restoreHunger(state, amount) {
  const hunger = Math.max(0, state.character.hunger - amount);
  return {
    ...state,
    character: { ...state.character, hunger },
    survival: {
      ...state.survival,
      severeHungerMinutes: hunger < SURVIVAL_RULES.severeHungerThreshold
        ? 0
        : state.survival.severeHungerMinutes,
    },
  };
}

export function restoreFromSleep(state) {
  if (state.character.health === 0) return state;
  const energyCap = state.illness ? SURVIVAL_RULES.illnessSleepEnergyCap : 100;
  const energy = Math.max(
    state.character.energy,
    Math.min(energyCap, state.character.energy + SURVIVAL_RULES.sleepEnergyRestore),
  );
  const rested = {
    ...state,
    character: {
      ...state.character,
      energy,
      health: state.character.hunger < SURVIVAL_RULES.sleepHealthRecoveryMaximumHunger
        ? Math.min(100, state.character.health + SURVIVAL_RULES.sleepHealthRestore)
        : state.character.health,
    },
    survival: {
      ...state.survival,
      severeExhaustionMinutes: 0,
      illnessRiskMinutes: 0,
    },
  };
  return rested;
}

export function getSurvivalStatus(character, illness = null) {
  const warnings = [];
  if (character.health <= 0) {
    return {
      condition: "Life ended",
      level: "critical",
      warnings: ["This life has ended. Its record is being preserved."],
    };
  }
  if (character.health <= SURVIVAL_RULES.healthWarningThreshold) {
    warnings.push("Health is low. Rest and avoid severe hunger or exhaustion.");
  }
  if (character.hunger >= SURVIVAL_RULES.severeHungerThreshold) {
    warnings.push("Severe hunger is causing health loss over time. Eat food soon.");
  } else if (character.hunger >= SURVIVAL_RULES.hungerWarningThreshold) {
    warnings.push("Hunger is high. Food will restore it.");
  }
  if (character.energy <= SURVIVAL_RULES.severeExhaustionThreshold) {
    warnings.push("Severe exhaustion is causing health loss over time. Sleep at home.");
  } else if (character.energy <= SURVIVAL_RULES.energyWarningThreshold) {
    warnings.push("Energy is low. Demanding activities require more energy.");
  }
  if (illness) {
    const remainingHours = Math.ceil(illness.remainingMinutes / 60);
    warnings.push(
      `${ILLNESS_TYPES.exhaustionFever.name} (${illness.severity}) is reducing recovery. Visit the Health Center or rest; about ${remainingHours} in-game hour${remainingHours === 1 ? "" : "s"} remain.`,
    );
  }
  if (warnings.some((warning) => warning.startsWith("Severe")) || character.health <= 25) {
    return { condition: "Critical", level: "critical", warnings };
  }
  if (warnings.length > 0) return { condition: "Needs attention", level: "warning", warnings };
  return { condition: "Stable", level: "stable", warnings: [] };
}
