import { BALANCE } from "./balanceConfig.js";

export const FISHING_RULES = Object.freeze({
  ...BALANCE.activities.fishing,
});

export const FISHING_SPOTS = Object.freeze([
  {
    id: FISHING_RULES.locationId,
    locationId: FISHING_RULES.locationId,
    name: "Riverside",
    description: `Fish during daylight in dry weather. Each attempt takes ${FISHING_RULES.durationMinutes} minutes and ${FISHING_RULES.energyCost} energy.`,
  },
]);

export const COOKING_RECIPES = Object.freeze([
  {
    id: 1,
    name: "Cooked Fish",
    ingredients: [{ itemName: "Fresh Fish", quantity: 1, productId: null }],
    outputName: "Cooked Fish",
    outputProductId: null,
    foodId: 6,
    durationMinutes: BALANCE.activities.cooking.recipes[1].durationMinutes,
    energyCost: BALANCE.activities.cooking.energyCost,
  },
  {
    id: 2,
    name: "Rice Meal",
    ingredients: [{ itemName: "Rice (1 kg)", quantity: 1, productId: 3 }],
    outputName: "Rice Meal",
    outputProductId: null,
    foodId: 7,
    durationMinutes: BALANCE.activities.cooking.recipes[2].durationMinutes,
    energyCost: BALANCE.activities.cooking.energyCost,
  },
  {
    id: 3,
    name: "Fish and Rice Meal",
    ingredients: [
      { itemName: "Fresh Fish", quantity: 1, productId: null },
      { itemName: "Rice (1 kg)", quantity: 1, productId: 3 },
    ],
    outputName: "Fish and Rice Meal",
    outputProductId: null,
    foodId: 8,
    durationMinutes: BALANCE.activities.cooking.recipes[3].durationMinutes,
    energyCost: BALANCE.activities.cooking.energyCost,
  },
]);

export const ERRAND_CATALOG = Object.freeze([
  {
    id: 1,
    title: "A Loaf for Selya",
    description: "Maria asks you to bring Aling Selya a loaf of bread for her neighbors.",
    giverResidentId: 1,
    receiverResidentId: 13,
    acceptLocationId: 2,
    deliveryLocationId: 13,
    itemName: "Bread",
    productId: 4,
    rewardPesos: BALANCE.activities.errands[1].rewardPesos,
    relationshipReward: 1,
  },
  {
    id: 2,
    title: "Water for the Route",
    description: "Mang Isko asks you to bring a bottle of water to Jun at the plaza.",
    giverResidentId: 8,
    receiverResidentId: 5,
    acceptLocationId: 7,
    deliveryLocationId: 5,
    itemName: "Bottled Water",
    productId: 1,
    rewardPesos: BALANCE.activities.errands[2].rewardPesos,
    relationshipReward: 1,
  },
]);

export function getCookingRecipe(recipeId) {
  return COOKING_RECIPES.find((recipe) => recipe.id === recipeId) ?? null;
}

export function getErrand(errandId) {
  return ERRAND_CATALOG.find((errand) => errand.id === errandId) ?? null;
}

export function createInitialErrandState() {
  return ERRAND_CATALOG.map((errand) => ({
    errandId: errand.id,
    status: "HIDDEN",
    discoveredDay: null,
    discoveredMinutes: null,
    acceptedDay: null,
    acceptedMinutes: null,
    completedDay: null,
    completedMinutes: null,
    completionApplied: false,
    history: [],
  }));
}

export function getErrandRecord(state, errandId) {
  return state.errands.find((record) => record.errandId === errandId) ?? null;
}

export function appendErrandEvent(record, event, targetId, day, minutes) {
  return {
    ...record,
    history: [...record.history, {
      id: record.history.length + 1,
      event,
      targetId,
      day,
      minutes,
    }],
  };
}

export function isFishingCatch(seed, attemptNumber, day) {
  const roll = (
    seed ^
    Math.imul(attemptNumber, 0x9e3779b1) ^
    Math.imul(day, 0x85ebca6b)
  ) >>> 0;
  return roll % FISHING_RULES.catchRollModulo !== FISHING_RULES.missRemainder;
}
