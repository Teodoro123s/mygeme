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

