import { describe, expect, it } from "vitest";
import { createInitialGameState } from "../src/database/gameState.js";
import {
  advanceSurvivalTime,
  getSurvivalStatus,
  restoreFromSleep,
  restoreHunger,
  SURVIVAL_RULES,
} from "../src/database/survivalSystem.js";

describe("central survival rules", () => {
  it("accumulates hunger gradually and applies configured activity energy costs", () => {
    const state = createInitialGameState();
    const first = advanceSurvivalTime(state, 5, "talk").state;
    const second = advanceSurvivalTime(first, 5, "talk").state;

    expect(first.character).toMatchObject({ hunger: 0, energy: 99 });
    expect(second.character).toMatchObject({ hunger: 1, energy: 98 });
    expect(second.survival.hungerRemainderMinutes).toBe(0);
    expect(second.minutes).toBe(490);
  });

  it("causes deterministic health loss only after severe hunger or exhaustion persists", () => {
    const hungry = createInitialGameState();
    hungry.character.hunger = SURVIVAL_RULES.severeHungerThreshold;
    hungry.character.health = 10;
    hungry.survival.severeHungerMinutes = SURVIVAL_RULES.hungerDamageIntervalMinutes - 1;
    const hungerDamage = advanceSurvivalTime(hungry, 1, "talk");
    expect(hungerDamage.state.character.health).toBe(5);
    expect(hungerDamage.state.survival.severeHungerMinutes).toBe(0);
    expect(hungerDamage.state.survival.deathCause).toBeNull();

    const exhausted = createInitialGameState();
    exhausted.character.energy = SURVIVAL_RULES.severeExhaustionThreshold;
    exhausted.character.health = 10;
    exhausted.survival.severeExhaustionMinutes = SURVIVAL_RULES.exhaustionDamageIntervalMinutes - 1;
    const exhaustionDamage = advanceSurvivalTime(exhausted, 1, "talk");
    expect(exhaustionDamage.state.character.health).toBe(8);
    expect(exhaustionDamage.state.survival.severeExhaustionMinutes).toBe(0);
  });

  it("marks a deterministic death and stops time when health reaches zero", () => {
    const state = createInitialGameState();
    state.character.hunger = SURVIVAL_RULES.severeHungerThreshold;
    state.character.health = SURVIVAL_RULES.hungerDamage;
    state.survival.severeHungerMinutes = SURVIVAL_RULES.hungerDamageIntervalMinutes - 1;

    const result = advanceSurvivalTime(state, 20, "travel");
    expect(result).toMatchObject({ died: true, elapsedMinutes: 1 });
    expect(result.state).toMatchObject({
      minutes: 481,
      character: { health: 0 },
      survival: { deathCause: "severe hunger" },
    });
  });

  it("caps sleep recovery and withholds health recovery while hunger is high", () => {
    const rested = createInitialGameState();
    rested.character.energy = 80;
    rested.character.health = 90;
    rested.character.hunger = SURVIVAL_RULES.sleepHealthRecoveryMaximumHunger;
    const next = restoreFromSleep(rested);
    expect(next.character.energy).toBe(100);
    expect(next.character.health).toBe(90);

    const fed = restoreHunger(rested, 20);
    const recovered = restoreFromSleep(fed);
    expect(recovered.character.hunger).toBe(60);
    expect(recovered.character.health).toBe(95);
  });

  it("classifies stable, warning, and critical conditions for the interface", () => {
    expect(getSurvivalStatus({ health: 100, hunger: 0, energy: 100 }).level).toBe("stable");
    expect(getSurvivalStatus({ health: 100, hunger: 80, energy: 100 })).toMatchObject({
      condition: "Needs attention",
      level: "warning",
    });
    expect(getSurvivalStatus({ health: 100, hunger: 90, energy: 100 })).toMatchObject({
      condition: "Critical",
      level: "critical",
    });
    expect(getSurvivalStatus({ health: 0, hunger: 90, energy: 0 }).condition).toBe("Life ended");
  });

  it("triggers a mild exhaustion illness after sustained exhaustion and recovers with time", () => {
    const exhausted = createInitialGameState();
    exhausted.character.energy = SURVIVAL_RULES.severeExhaustionThreshold;
    const ill = advanceSurvivalTime(exhausted, SURVIVAL_RULES.illnessTriggerMinutes, "talk").state;

    expect(ill.illness).toMatchObject({
      type: "exhaustion_fever",
      severity: "mild",
      durationMinutes: SURVIVAL_RULES.illnessDurationMinutes,
      remainingMinutes: SURVIVAL_RULES.illnessDurationMinutes,
    });
    expect(getSurvivalStatus(ill.character, ill.illness).warnings.join(" "))
      .toContain("Health Center");

    const firstRest = advanceSurvivalTime(ill, 480, "sleep", { resting: true }).state;
    expect(firstRest.illness.remainingMinutes).toBe(240);
    expect(restoreFromSleep(firstRest).character.energy).toBe(SURVIVAL_RULES.illnessSleepEnergyCap);
    const recovered = advanceSurvivalTime(firstRest, 240, "sleep", { resting: true }).state;
    expect(recovered.illness).toBeNull();
  });
});
