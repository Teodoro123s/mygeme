import { quest } from "./storyData.js";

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
    weather: "Sunny",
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
    discoveries: {
      residentIds: [],
      clueIds: [],
    },
    conversationHistory: [],
  };
}
