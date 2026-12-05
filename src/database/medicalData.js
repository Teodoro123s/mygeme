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
    costPesos: 55,
    healthRestore: 30,
    energyRestore: 35,
    clearsIllness: true,
    description: "Restores up to 30 health and 35 energy, and clears a current illness.",
  },
]);

export function getMedicalTreatment(treatmentId) {
  return medicalTreatments.find((treatment) => treatment.id === treatmentId);
}
