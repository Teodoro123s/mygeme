import { quest } from "./storyData.js";
import { createInitialStoreInventory } from "./shopData.js";
import { getWeatherAt } from "./weatherSystem.js";
import { createInitialRelationships } from "./socialSystem.js";

export function createInitialGameState() {
  return {
    character: {
      name: "Bayan",
      health: 100,
      hunger: 0,
      energy: 100,
      money: 500,
      locationId: 1,
    },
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
    activeConversation: null,
    inventory: [],
    storeInventory: createInitialStoreInventory(),
    storeTransactions: [],
    foodConsumptions: [],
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
    conversationHistory: [],
  };
}
