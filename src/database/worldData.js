export const locations = [
  { id: 1, name: "Player's House", type: "home", x: 0.18125, y: 0.34545, color: 0xd5a45e },
  { id: 2, name: "Sari-Sari Store", type: "store", x: 0.40625, y: 0.5, color: 0xd77a59 },
  { id: 3, name: "Barangay Hall", type: "hall", x: 0.63125, y: 0.34545, color: 0xe3bd72 },
  { id: 4, name: "School", type: "school", x: 0.8625, y: 0.5, color: 0x7d9bb2 },
  { id: 5, name: "Barangay Plaza", type: "plaza", x: 0.63125, y: 0.66364, color: 0x91aa72 },
  { id: 6, name: "Public Market", type: "market", x: 0.15, y: 0.79, color: 0xd7a45e },
  { id: 7, name: "Carinderia", type: "carinderia", x: 0.36, y: 0.8, color: 0xc4815a },
  { id: 8, name: "Rice Farm", type: "farm", x: 0.83, y: 0.78, color: 0x8cad6c },
  { id: 9, name: "Transport Terminal", type: "terminal", x: 0.83, y: 0.16, color: 0x8a9ba0 },
  { id: 10, name: "Barangay Health Center", type: "health-center", x: 0.53, y: 0.15, color: 0x8eb5a1 },
];

export const connections = [
  [1, 2], [2, 3], [3, 4], [3, 5], [2, 5], [3, 10], [9, 10],
  [1, 6], [5, 6], [2, 7], [6, 7], [4, 8], [5, 8], [3, 9], [8, 9],
];

export const residents = [
  { id: 1, name: "Aling Maria", occupation: "Sari-sari store owner", personality: "Warm and observant", location_id: 2, basic_dialogue: "Welcome to my sari-sari store! I have everyday essentials for sale. A package for someone here went missing, too." },
  { id: 2, name: "Mang Tonyo", occupation: "Retired farmer", personality: "Patient and thoughtful", location_id: 5, basic_dialogue: "The plaza is where the barangay's little stories meet." },
  { id: 3, name: "Kapitan Ramon", occupation: "Barangay captain", personality: "Practical and kind", location_id: 3, basic_dialogue: "Good day. Let me know if the community needs anything." },
  { id: 4, name: "Ana", occupation: "Student", personality: "Curious and bright", location_id: 4, basic_dialogue: "We heard a tricycle stopped by the school earlier." },
  { id: 5, name: "Jun", occupation: "Tricycle driver", personality: "Easygoing and helpful", location_id: 5, basic_dialogue: "I know these roads like the back of my hand." },
  { id: 6, name: "Nurse Liza", occupation: "Barangay health worker", personality: "Calm and reassuring", location_id: 10, basic_dialogue: "Welcome to the Barangay Health Center. You can inspect available_treatments and use a validated medical treatment action here." },
];

export const clues = [
  { id: 1, name: "Muddy Receipt", location_id: 5, description: "A smudged tricycle receipt points toward the school route." },
  { id: 2, name: "Missing Package", location_id: 4, description: "A parcel in the school office is waiting to be returned to its recipient." },
];
