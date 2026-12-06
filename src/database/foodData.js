import { BALANCE } from "./balanceConfig.js";

export const MAX_EAT_QUANTITY = 10;

export const foodItems = [
  { productId: 2, name: "Canned Sardines", hungerRestore: BALANCE.foodHungerRestore[2] },
  { productId: 3, name: "Rice (1 kg)", hungerRestore: BALANCE.foodHungerRestore[3] },
  { productId: 4, name: "Bread", hungerRestore: BALANCE.foodHungerRestore[4] },
  { productId: 5, name: "Instant Noodles", hungerRestore: BALANCE.foodHungerRestore[5] },
  { productId: 6, name: "Cooked Fish", hungerRestore: BALANCE.foodHungerRestore[6] },
  { productId: 7, name: "Rice Meal", hungerRestore: BALANCE.foodHungerRestore[7] },
  { productId: 8, name: "Fish and Rice Meal", hungerRestore: BALANCE.foodHungerRestore[8] },
];

export function getFoodItem(productId) {
  return foodItems.find((item) => item.productId === productId);
}
