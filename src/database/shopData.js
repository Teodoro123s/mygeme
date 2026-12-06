import { BALANCE } from "./balanceConfig.js";

export const SELL_PRICE_PERCENT = BALANCE.store.sellPricePercent;

export const shopProducts = BALANCE.store.products.map((product) => ({
  ...product,
  sellPricePesos: Math.floor(product.pricePesos * SELL_PRICE_PERCENT / 100),
}));

export function createInitialStoreInventory() {
  return shopProducts.map((product) => ({
    productId: product.id,
    stock: product.initialStock,
  }));
}
