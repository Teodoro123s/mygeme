PRAGMA foreign_keys = ON;

CREATE TABLE locations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  location_type TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE location_connections (
  from_location_id INTEGER NOT NULL REFERENCES locations(id),
  to_location_id INTEGER NOT NULL REFERENCES locations(id),
  PRIMARY KEY (from_location_id, to_location_id)
);

CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE residents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  occupation TEXT NOT NULL,
  personality TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  basic_dialogue TEXT NOT NULL
);

CREATE TABLE clues (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  description TEXT NOT NULL
);

CREATE TABLE player_status (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  health INTEGER NOT NULL CHECK (health BETWEEN 0 AND 100),
  hunger INTEGER NOT NULL CHECK (hunger BETWEEN 0 AND 100),
  energy INTEGER NOT NULL CHECK (energy BETWEEN 0 AND 100),
  money INTEGER NOT NULL CHECK (money >= 0),
  location_id INTEGER NOT NULL REFERENCES locations(id)
);

CREATE TABLE player_actions (
  id INTEGER PRIMARY KEY,
  action_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL
);

CREATE TABLE conversations (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  resident_id INTEGER NOT NULL REFERENCES residents(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('TALK', 'DIALOGUE')),
  message TEXT NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL
);

CREATE TABLE discoveries (
  player_id INTEGER NOT NULL REFERENCES players(id),
  discovery_type TEXT NOT NULL CHECK (discovery_type IN ('resident', 'clue')),
  record_id INTEGER NOT NULL,
  PRIMARY KEY (player_id, discovery_type, record_id)
);

CREATE TABLE dialogue_options (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL REFERENCES residents(id),
  prompt TEXT NOT NULL,
  option_key TEXT NOT NULL UNIQUE
);

CREATE TABLE quests (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_money INTEGER NOT NULL CHECK (reward_money >= 0)
);

CREATE TABLE quest_objectives (
  id INTEGER PRIMARY KEY,
  quest_id INTEGER NOT NULL REFERENCES quests(id),
  sequence INTEGER NOT NULL,
  description TEXT NOT NULL,
  UNIQUE (quest_id, sequence)
);

CREATE TABLE player_quests (
  player_id INTEGER NOT NULL REFERENCES players(id),
  quest_id INTEGER NOT NULL REFERENCES quests(id),
  status TEXT NOT NULL CHECK (status IN ('available', 'active', 'completed')),
  stage INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, quest_id)
);

CREATE TABLE player_quest_objectives (
  player_id INTEGER NOT NULL REFERENCES players(id),
  objective_id INTEGER NOT NULL REFERENCES quest_objectives(id),
  is_complete INTEGER NOT NULL CHECK (is_complete IN (0, 1)),
  PRIMARY KEY (player_id, objective_id)
);

CREATE TABLE inventory (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE game_clock (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  weather TEXT NOT NULL
);

CREATE TABLE story_flags (
  player_id INTEGER NOT NULL REFERENCES players(id),
  flag_name TEXT NOT NULL,
  flag_value INTEGER NOT NULL,
  PRIMARY KEY (player_id, flag_name)
);

CREATE INDEX residents_location_idx ON residents(location_id);
CREATE INDEX conversations_resident_idx ON conversations(resident_id);
CREATE INDEX quest_objectives_quest_idx ON quest_objectives(quest_id, sequence);
CREATE INDEX discoveries_player_idx ON discoveries(player_id, discovery_type);
