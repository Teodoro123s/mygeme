export const locations = [
  { id: 1, name: "Player's House", type: "home", x: 0.1125, y: 0.38182, color: 0xd5a45e, description: "A modest home on the edge of Purok San Isidro. You can cook simple meals here." },
  { id: 2, name: "Sari-Sari Store", type: "store", x: 0.375, y: 0.38182, color: 0xd77a59, description: "Aling Maria's neighborhood shop stocks everyday essentials." },
  { id: 3, name: "Barangay Hall", type: "hall", x: 0.625, y: 0.38182, color: 0xe3bd72, description: "The barangay hall is a gathering place for community matters." },
  { id: 4, name: "School", type: "school", x: 0.8875, y: 0.38182, color: 0x7d9bb2, description: "A small public school serving the neighborhood's children." },
  { id: 5, name: "Barangay Plaza", type: "plaza", x: 0.625, y: 0.61818, color: 0x91aa72, description: "A shaded plaza where residents gather and share local news." },
  { id: 6, name: "Public Market", type: "market", x: 0.1125, y: 0.61818, color: 0xd7a45e, description: "The public market's stalls bring local growers and shoppers together." },
  { id: 7, name: "Carinderia", type: "carinderia", x: 0.375, y: 0.76364, color: 0xc4815a, description: "A family-run eatery beside the village road. Its kitchen is available for simple cooking." },
  { id: 8, name: "Rice Farm", type: "farm", x: 0.8875, y: 0.61818, color: 0x8cad6c, description: "Green rice fields stretch beyond the edge of the barangay." },
  { id: 9, name: "Transport Terminal", type: "terminal", x: 0.8875, y: 0.14545, color: 0x8a9ba0, description: "The tricycle terminal connects residents with nearby communities." },
  { id: 10, name: "Barangay Health Center", type: "health-center", x: 0.625, y: 0.14545, color: 0x8eb5a1, description: "Nurse Liza provides basic care at the community health center." },
  { id: 11, name: "Riverside", type: "riverside", x: 0.1125, y: 0.14545, color: 0x6f9fa1, description: "A quiet riverbank path runs along the barangay's western edge. Fish here during daylight in dry weather." },
  { id: 12, name: "Church", type: "church", x: 0.375, y: 0.14545, color: 0xc9b58e, description: "A small neighborhood church with a bell tower and shaded steps." },
  { id: 13, name: "Residential Area", type: "residential", x: 0.1125, y: 0.87273, color: 0xc8976c, description: "A calm lane of family homes just beyond the public market." },
  { id: 14, name: "Internet Café", type: "internet-cafe", x: 0.625, y: 0.87273, color: 0x7197a2, description: "A small internet café where neighbors meet and catch up." },
  { id: 15, name: "Boarding House", type: "boarding-house", x: 0.8875, y: 0.87273, color: 0xb38a70, description: "A modest boarding house offering overnight rooms to travelers." },
];

export const connections = [
  [1, 2], [2, 3], [3, 4], [3, 5], [2, 5], [3, 10], [9, 10],
  [1, 6], [5, 6], [2, 7], [6, 7], [4, 8], [5, 8], [3, 9], [8, 9],
  [11, 1], [11, 12], [12, 2], [13, 1], [13, 6], [14, 4], [14, 15], [15, 8],
];

export const residents = [
  { id: 1, name: "Aling Maria", occupation: "Sari-sari store owner", personality: "Warm and observant", usual_location_id: 2, basic_dialogue: "Welcome to my sari-sari store! I have everyday essentials for sale. A package for someone here went missing, too." },
  { id: 2, name: "Mang Tonyo", occupation: "Retired farmer", personality: "Patient and thoughtful", usual_location_id: 5, basic_dialogue: "The plaza is where the barangay's little stories meet." },
  { id: 3, name: "Kapitan Ramon", occupation: "Barangay captain", personality: "Practical and kind", usual_location_id: 3, basic_dialogue: "Good day. Let me know if the community needs anything." },
  { id: 4, name: "Ana", occupation: "Student", personality: "Curious and bright", usual_location_id: 4, basic_dialogue: "We heard a tricycle stopped by the school earlier." },
  { id: 5, name: "Jun", occupation: "Tricycle driver", personality: "Easygoing and helpful", usual_location_id: 5, basic_dialogue: "I know these roads like the back of my hand." },
  { id: 6, name: "Nurse Liza", occupation: "Barangay health worker", personality: "Calm and reassuring", usual_location_id: 10, basic_dialogue: "Welcome to the Barangay Health Center. You can inspect available_treatments and use a validated medical treatment action here." },
  { id: 7, name: "Rosa", occupation: "Market vendor", personality: "Direct and cheerful", usual_location_id: 6, basic_dialogue: "Good morning! The market is lively today; I have fresh vegetables on my stall." },
  { id: 8, name: "Mang Isko", occupation: "Carinderia owner", personality: "Hospitable and humorous", usual_location_id: 7, basic_dialogue: "Pull up a chair. The best stories are shared over a warm meal." },
  { id: 9, name: "Tiya Nena", occupation: "Rice farmer", personality: "Steady and resourceful", usual_location_id: 8, basic_dialogue: "The fields need patient hands, especially when the planting season begins." },
  { id: 10, name: "Berto", occupation: "Tricycle driver", personality: "Talkative and reliable", usual_location_id: 9, basic_dialogue: "I know the roads around here. Check the location connections before setting off." },
  { id: 11, name: "Mang Pilo", occupation: "Riverside caretaker", personality: "Quiet and observant", usual_location_id: 11, basic_dialogue: "The river is calm this morning. It is a good place to pause and listen." },
  { id: 12, name: "Ate Pilar", occupation: "Church caretaker", personality: "Gentle and welcoming", usual_location_id: 12, basic_dialogue: "The church doors are open to everyone looking for a quiet moment." },
  { id: 13, name: "Aling Selya", occupation: "Home-based seamstress", personality: "Patient and kind", usual_location_id: 13, basic_dialogue: "Neighbors look out for one another along this lane." },
  { id: 14, name: "Emil", occupation: "Internet café attendant", personality: "Curious and upbeat", usual_location_id: 14, basic_dialogue: "Welcome! Folks come by to catch up and share the latest neighborhood news." },
  { id: 15, name: "Aling Tess", occupation: "Boarding house owner", personality: "Practical and caring", usual_location_id: 15, basic_dialogue: "Travelers can rest here for ₱30. Check rest_locations for the rules before using SLEEP." },
  { id: 16, name: "Teacher Mila", occupation: "School teacher", personality: "Encouraging and thoughtful", usual_location_id: 4, basic_dialogue: "A little curiosity can open a whole world. Keep asking good questions." },
  { id: 17, name: "Sam", occupation: "Student", personality: "Inventive and friendly", usual_location_id: 4, basic_dialogue: "After class, I like hearing what is happening around the barangay." },
  { id: 18, name: "Niko", occupation: "Barangay clerk", personality: "Organized and helpful", usual_location_id: 3, basic_dialogue: "I help keep the community notices in order. You can inspect public locations and residents with SQL." },
];

export const clues = [
  { id: 1, name: "Muddy Receipt", location_id: 5, description: "A smudged tricycle receipt points toward the school route." },
  { id: 2, name: "Missing Package", location_id: 4, description: "A parcel in the school office is waiting to be returned to its recipient." },
];
