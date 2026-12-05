import { describe, expect, it } from "vitest";
import { advanceSurvivalTime } from "../src/database/survivalSystem.js";
import {
  getNextWeatherChange,
  getWeatherActivityAvailability,
  getWeatherAt,
} from "../src/database/weatherSystem.js";

describe("deterministic weather", () => {
  it("uses six-hour in-game intervals and rotates the sequence by day", () => {
    expect(getWeatherAt(1, 0).id).toBe("STORMY");
    expect(getWeatherAt(1, 359).id).toBe("STORMY");
    expect(getWeatherAt(1, 360).id).toBe("SUNNY");
    expect(getWeatherAt(1, 720).id).toBe("CLOUDY");
    expect(getWeatherAt(1, 1080).id).toBe("RAINY");
    expect(getWeatherAt(2, 0).id).toBe("SUNNY");
    expect(getWeatherAt(2, 1080).id).toBe("STORMY");
  });

  it("reports the next weather boundary across normal time and midnight", () => {
    expect(getNextWeatherChange(1, 720)).toEqual({ day: 1, minutes: 1080 });
    expect(getNextWeatherChange(1, 1439)).toEqual({ day: 2, minutes: 0 });
  });

  it("updates weather at clock transitions and rolls it over with the game day", () => {
    const state = {
      day: 1,
      minutes: 359,
      weather: "STORMY",
      character: { health: 100, hunger: 0, energy: 100 },
      survival: {
        hungerRemainderMinutes: 0,
        severeHungerMinutes: 0,
        severeExhaustionMinutes: 0,
        illnessRiskMinutes: 0,
        deathCause: null,
      },
      illness: null,
    };
    const morning = advanceSurvivalTime(state, 1, "talk").state;
    expect(morning).toMatchObject({ day: 1, minutes: 360, weather: "SUNNY" });

    const midnight = advanceSurvivalTime({
      ...state,
      minutes: 1439,
      weather: "RAINY",
    }, 1, "talk").state;
    expect(midnight).toMatchObject({ day: 2, minutes: 0, weather: "SUNNY" });
  });

  it("restricts exposed farm work in rain and storms, not covered activities", () => {
    expect(getWeatherActivityAvailability("WORK", 8, "RAINY")).toMatchObject({
      isAvailable: false,
    });
    expect(getWeatherActivityAvailability("WORK", 8, "STORMY")).toMatchObject({
      isAvailable: false,
    });
    expect(getWeatherActivityAvailability("WORK", 8, "CLOUDY")).toMatchObject({
      isAvailable: true,
    });
    expect(getWeatherActivityAvailability("WORK", 7, "STORMY")).toMatchObject({
      isAvailable: true,
    });
    expect(getWeatherActivityAvailability("MEDICAL_TREATMENT", 10, "STORMY")).toMatchObject({
      isAvailable: true,
    });
    expect(getWeatherActivityAvailability("UNSUPPORTED", 10, "STORMY")).toBeNull();
  });
});
