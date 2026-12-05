export const dialogueOptions = [
  { id: 1, resident_id: 1, prompt: "Ask about the missing package", option_key: "MARIA_PACKAGE" },
  { id: 2, resident_id: 1, prompt: "Ask what she saw near the store", option_key: "MARIA_SIGHTING" },
  { id: 3, resident_id: 2, prompt: "Ask about activity around the plaza", option_key: "TONYO_PLAZA" },
  { id: 4, resident_id: 5, prompt: "Ask Jun about the package route", option_key: "JUN_ROUTE" },
  { id: 5, resident_id: 4, prompt: "Ask Ana about the delivery", option_key: "ANA_DELIVERY" },
  { id: 6, resident_id: 3, prompt: "Ask Kapitan Ramon for local news", option_key: "KAPITAN_NEWS" },
  { id: 7, resident_id: 1, prompt: "Ask what products are for sale", option_key: "MARIA_STORE" },
  { id: 8, resident_id: 6, prompt: "Ask Nurse Liza about health services", option_key: "LIZA_TREATMENT" },
];

export const quest = {
  id: 1,
  title: "The Missing Package",
  description: "Help Aling Maria trace a package that disappeared from the neighborhood.",
  reward_money: 100,
  objectives: [
    "Accept Aling Maria's request at the sari-sari store",
    "Ask Aling Maria about the missing package",
    "Investigate the muddy receipt at the barangay plaza",
    "Ask Jun about the package route",
    "Investigate the delivery at the school",
  ],
};

export const storyText = {
  questAccepted: "Quest accepted: The Missing Package. Ask Aling Maria about it through a dialogue option.",
  mariaPackage: 'Aling Maria: "A tricycle carried the package toward the plaza. I found a muddy receipt there."',
  receiptFound: "You found the {clue}. The route leads toward Jun, who is waiting at the plaza.",
  junRoute: 'Jun: "I delivered the package to Ana at the school. She must still have it."',
  packageFound: "You found the package in the school office and returned it to Ana. Quest complete! +₱{reward}.",
  itemPurchased: 'Aling Maria smiles: "Thank you!" You bought {product} for ₱{price}.',
  itemSold: 'Aling Maria says: "I can resell this. Salamat!" You sold {product} for ₱{price}.',
  itemUnknownProduct: 'Aling Maria says: "That store product does not exist."',
  itemOutOfStock: 'Aling Maria says: "Sorry, {product} is out of stock."',
  itemInsufficientMoney: 'Aling Maria says: "You need ₱{price} to buy {product}."',
  itemNotOwned: 'Aling Maria says: "I can only buy back {product} if you own one."',
  jobAccepted: "You accepted {job} at {location}. Work sessions pay on completion.",
  workCompleted: "You completed a {job} shift and earned ₱{wage}.",
  jobLeft: "You left your position as {job}. Your employment history is preserved.",
  dialogueResponses: {
    TONYO_PLAZA: 'Mang Tonyo: "I saw a receipt flutter toward the plaza fountain after a tricycle passed."',
    ANA_DELIVERY: 'Ana: "A tricycle stopped by the school gate. Someone carried a parcel inside."',
    KAPITAN_NEWS: 'Kapitan Ramon: "A package has been reported missing. I hope the neighbors can help."',
    MARIA_SIGHTING: 'Aling Maria: "The driver headed toward the plaza. A muddy receipt was left behind."',
    MARIA_STORE: 'Aling Maria: "I stock water, sardines, rice, bread, and instant noodles. You can inspect prices and stock with SELECT from shop_inventory. I buy back store items at half price, rounded down to whole pesos."',
    LIZA_TREATMENT: 'Nurse Liza: "Prolonged exhaustion can bring on a mild exhaustion fever. Rest helps, and I can treat you here. Check available_treatments before choosing a SQL action."',
  },
};
