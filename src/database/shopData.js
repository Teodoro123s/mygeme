export const SELL_PRICE_PERCENT = 50;

export const shopProducts = [
  {
    id: 1,
    name: "Bottled Water",
    pricePesos: 15,
    sellPricePesos: Math.floor(15 * SELL_PRICE_PERCENT / 100),
    initialStock: 30,
  },
  {
    id: 2,
    name: "Canned Sardines",
    pricePesos: 25,
    sellPricePesos: Math.floor(25 * SELL_PRICE_PERCENT / 100),
    initialStock: 20,
  },
  {
    id: 3,
    name: "Rice (1 kg)",
    pricePesos: 55,
    sellPricePesos: Math.floor(55 * SELL_PRICE_PERCENT / 100),
    initialStock: 15,
  },
  {
    id: 4,
    name: "Bread",
    pricePesos: 12,
    sellPricePesos: Math.floor(12 * SELL_PRICE_PERCENT / 100),
    initialStock: 20,
  },
  {
    id: 5,
    name: "Instant Noodles",
    pricePesos: 18,
    sellPricePesos: Math.floor(18 * SELL_PRICE_PERCENT / 100),
    initialStock: 25,
  },
];

export function createInitialStoreInventory() {
  return shopProducts.map((product) => ({
    productId: product.id,
    stock: product.initialStock,
  }));
}
