export const MAX_EAT_QUANTITY = 10;

export const foodItems = [
  { productId: 2, name: "Canned Sardines", hungerRestore: 40 },
  { productId: 3, name: "Rice (1 kg)", hungerRestore: 55 },
  { productId: 4, name: "Bread", hungerRestore: 24 },
  { productId: 5, name: "Instant Noodles", hungerRestore: 30 },
];

export function getFoodItem(productId) {
  return foodItems.find((item) => item.productId === productId);
}
