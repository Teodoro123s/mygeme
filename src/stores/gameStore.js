import { create } from "zustand";
import { createInitialGameState } from "../database/actionProcessor.js";

export const useGameStore = create((set) => ({
  gameState: createInitialGameState(),
  setGameState: (gameState) => set({ gameState }),
}));
