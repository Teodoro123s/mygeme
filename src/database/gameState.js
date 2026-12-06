import { quest } from "./storyData.js";
import { createInitialStoreInventory } from "./shopData.js";
import { getWeatherAt } from "./weatherSystem.js";
import { createInitialRelationships } from "./socialSystem.js";
import { createInitialSafetyState } from "./dangerSystem.js";
import { createInitialMysteryState } from "./mysterySystem.js";
import { createInitialCharacterStoryState } from "./characterStorySystem.js";
import { createLifeState } from "./lifeSystem.js";
import { createInitialErrandState } from "./activitySystem.js";
import { BALANCE } from "./balanceConfig.js";

export function createInitialGameState(options = {}) {
  const life = createLifeState(options);
  return {
    character: {
      id: life.id,
      name: "Bayan",
      health: BALANCE.starting.health,
      hunger: BALANCE.starting.hunger,
      energy: BALANCE.starting.energy,
      money: BALANCE.starting.moneyPesos,
      locationId: BALANCE.starting.locationId,
    },
    life,
    day: 1,
    minutes: 480,
    weather: getWeatherAt(1, 480).id,
    quest: {
      id: quest.id,
      title: quest.title,
      description: quest.description,
      status: "available",
      stage: 0,
      objectives: quest.objectives.map((description) => ({ description, complete: false })),
    },
    mystery: createInitialMysteryState(),
    characterStories: createInitialCharacterStoryState(),
    activeConversation: null,
    inventory: [],
    storeInventory: createInitialStoreInventory(),
    storeTransactions: [],
    foodConsumptions: [],
    fishingHistory: [],
    cookingHistory: [],
    errands: createInitialErrandState(),
    sleepSessions: [],
    illness: null,
    treatmentHistory: [],
    survival: {
      hungerRemainderMinutes: 0,
      severeHungerMinutes: 0,
      severeExhaustionMinutes: 0,
      illnessRiskMinutes: 0,
      deathCause: null,
    },
    currentEmployment: null,
    employmentHistory: [],
    workSessions: [],
    discoveries: {
      residentIds: [],
      clueIds: [],
    },
    relationships: createInitialRelationships(),
    gossipDiscoveries: [],
    socialHistory: [],
    safety: createInitialSafetyState(),
    eventHistory: [],
    conversationHistory: [],
  };
}
