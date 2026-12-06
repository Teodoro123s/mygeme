import { BALANCE } from "./balanceConfig.js";

export const ILLNESS_TYPES = Object.freeze({
  exhaustionFever: {
    type: "exhaustion_fever",
    name: "Exhaustion fever",
    severity: "mild",
  },
});

export const medicalTreatments = Object.freeze([
  {
    id: 1,
    name: "Health Center treatment",
    locationId: 10,
    costPesos: BALANCE.medical.costPesos,
    healthRestore: BALANCE.medical.healthRestore,
    energyRestore: BALANCE.medical.energyRestore,
    clearsIllness: true,
    description: "Restores up to 30 health and 35 energy, and clears a current illness.",
  },
]);

export function getMedicalTreatment(treatmentId) {
  return medicalTreatments.find((treatment) => treatment.id === treatmentId);
}
