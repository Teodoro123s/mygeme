CREATE TABLE locations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  location_type TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE location_connections (
  from_location_id INTEGER NOT NULL,
  to_location_id INTEGER NOT NULL,
  PRIMARY KEY (from_location_id, to_location_id)
);

CREATE TABLE residents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  occupation TEXT NOT NULL,
  personality TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  basic_dialogue TEXT NOT NULL
);

CREATE TABLE world_clock (
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  time_text TEXT NOT NULL,
  period TEXT NOT NULL
);

CREATE TABLE weather_status (
  weather_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  visual_effects TEXT NOT NULL,
  next_change_day INTEGER NOT NULL,
  next_change_minutes INTEGER NOT NULL
);

CREATE TABLE weather_activity_status (
  action_type TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  activity TEXT NOT NULL,
  weather_available INTEGER NOT NULL CHECK (weather_available IN (0, 1)),
  reason TEXT NOT NULL,
  PRIMARY KEY (action_type, location_id)
);

CREATE TABLE resident_status (
  resident_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  occupation TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  activity TEXT NOT NULL,
  is_available INTEGER NOT NULL CHECK (is_available IN (0, 1))
);

CREATE TABLE business_status (
  location_id INTEGER PRIMARY KEY,
  business_name TEXT NOT NULL,
  operating_hours TEXT NOT NULL,
  is_open INTEGER NOT NULL CHECK (is_open IN (0, 1)),
  status TEXT NOT NULL
);

CREATE TABLE clues (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE quests (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_money INTEGER NOT NULL
);

CREATE TABLE quest_objectives (
  id INTEGER PRIMARY KEY,
  quest_id INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE dialogue_options (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  option_key TEXT NOT NULL
);

CREATE TABLE my_relationships (
  resident_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  relationship_score INTEGER NOT NULL CHECK (relationship_score BETWEEN 0 AND 100),
  trust INTEGER NOT NULL CHECK (trust BETWEEN 0 AND 100),
  friendship_status TEXT NOT NULL,
  last_interaction_day INTEGER,
  discovered_information_count INTEGER NOT NULL CHECK (discovered_information_count >= 0)
);

CREATE TABLE available_gossip (
  gossip_id INTEGER PRIMARY KEY,
  source_resident_id INTEGER NOT NULL,
  source_name TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  subject_resident_id INTEGER,
  subject_name TEXT,
  reliability TEXT NOT NULL,
  discovery_status TEXT NOT NULL CHECK (discovery_status = 'unknown')
);

CREATE TABLE my_gossip (
  gossip_id INTEGER PRIMARY KEY,
  source_resident_id INTEGER NOT NULL,
  source_name TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  subject_resident_id INTEGER,
  subject_name TEXT,
  content TEXT NOT NULL,
  reliability TEXT NOT NULL,
  verification_status TEXT NOT NULL,
  heard_day INTEGER NOT NULL,
  heard_minutes INTEGER NOT NULL,
  verification_hint TEXT NOT NULL,
  questioned_resident_count INTEGER NOT NULL CHECK (questioned_resident_count >= 0)
);

CREATE TABLE player_status (
  player_name TEXT NOT NULL,
  health INTEGER NOT NULL,
  hunger INTEGER NOT NULL,
  energy INTEGER NOT NULL,
  money INTEGER NOT NULL,
  location_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  weather TEXT NOT NULL,
  illness_type TEXT,
  illness_severity TEXT,
  illness_minutes_remaining INTEGER NOT NULL
);

CREATE TABLE conversation_history (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL,
  entry_type TEXT NOT NULL,
  message TEXT NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL
);

CREATE TABLE shop_inventory (
  product_id INTEGER PRIMARY KEY,
  product_name TEXT NOT NULL,
  price INTEGER NOT NULL,
  sell_price INTEGER NOT NULL,
  stock INTEGER NOT NULL
);

CREATE TABLE inventory (
  item_name TEXT PRIMARY KEY,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE available_jobs (
  job_id INTEGER PRIMARY KEY,
  job_name TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  wage_per_session INTEGER NOT NULL,
  minimum_energy INTEGER NOT NULL,
  max_sessions_per_day INTEGER NOT NULL,
  shift_start_minute INTEGER NOT NULL,
  shift_end_minute INTEGER NOT NULL
);

CREATE TABLE food_items (
  product_id INTEGER PRIMARY KEY,
  product_name TEXT NOT NULL,
  hunger_restore INTEGER NOT NULL CHECK (hunger_restore > 0)
);

CREATE TABLE available_treatments (
  treatment_id INTEGER PRIMARY KEY,
  treatment_name TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  cost_pesos INTEGER NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE rest_locations (
  location_id INTEGER PRIMARY KEY,
  location_name TEXT NOT NULL,
  rest_type TEXT NOT NULL,
  cost_pesos INTEGER NOT NULL CHECK (cost_pesos >= 0)
);

