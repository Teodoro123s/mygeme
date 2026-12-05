export const locations = [
  { id: 1, name: "Player's House", type: "home", x: 0.18125, y: 0.34545, color: 0xd5a45e },
  { id: 2, name: "Sari-Sari Store", type: "store", x: 0.40625, y: 0.5, color: 0xd77a59 },
  { id: 3, name: "Barangay Hall", type: "hall", x: 0.63125, y: 0.34545, color: 0xe3bd72 },
  { id: 4, name: "School", type: "school", x: 0.8625, y: 0.5, color: 0x7d9bb2 },
  { id: 5, name: "Barangay Plaza", type: "plaza", x: 0.63125, y: 0.66364, color: 0x91aa72 },
];

export const connections = [[1, 2], [2, 3], [3, 4], [3, 5], [2, 5]];

export const residents = [
  { id: 1, name: "Aling Maria", occupation: "Sari-sari store owner", personality: "Warm and observant", location_id: 2, basic_dialogue: "A package for someone here went missing. I hope it turns up." },
  { id: 2, name: "Mang Tonyo", occupation: "Retired farmer", personality: "Patient and thoughtful", location_id: 5, basic_dialogue: "The plaza is where the barangay's little stories meet." },
  { id: 3, name: "Kapitan Ramon", occupation: "Barangay captain", personality: "Practical and kind", location_id: 3, basic_dialogue: "Good day. Let me know if the community needs anything." },
  { id: 4, name: "Ana", occupation: "Student", personality: "Curious and bright", location_id: 4, basic_dialogue: "We heard a tricycle stopped by the school earlier." },
  { id: 5, name: "Jun", occupation: "Tricycle driver", personality: "Easygoing and helpful", location_id: 5, basic_dialogue: "I know these roads like the back of my hand." },
];

export const clues = [
  { id: 1, name: "Muddy Receipt", location_id: 5, description: "A smudged tricycle receipt points toward the school route." },
  { id: 2, name: "Missing Package", location_id: 4, description: "A parcel in the school office is waiting to be returned to its recipient." },
];
