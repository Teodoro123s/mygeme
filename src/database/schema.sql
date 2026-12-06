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
  minutes INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 10)
);

CREATE TABLE conversations (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  resident_id INTEGER NOT NULL REFERENCES residents(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('TALK', 'DIALOGUE', 'STORE')),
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

CREATE TABLE store_products (
  product_id INTEGER PRIMARY KEY,
  product_name TEXT NOT NULL UNIQUE,
  price_pesos INTEGER NOT NULL CHECK (price_pesos > 0),
  sell_price_pesos INTEGER NOT NULL CHECK (sell_price_pesos > 0)
);

CREATE TABLE store_inventory (
  product_id INTEGER PRIMARY KEY REFERENCES store_products(product_id),
  stock INTEGER NOT NULL CHECK (stock >= 0)
);

CREATE TABLE inventory (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  product_id INTEGER REFERENCES store_products(product_id),
  UNIQUE (player_id, item_name),
  UNIQUE (player_id, product_id)
);

CREATE TABLE purchase_history (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES store_products(product_id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_pesos INTEGER NOT NULL CHECK (unit_price_pesos > 0),
  total_price_pesos INTEGER NOT NULL CHECK (total_price_pesos > 0),
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439)
);

CREATE TABLE selling_history (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES store_products(product_id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_pesos INTEGER NOT NULL CHECK (unit_price_pesos > 0),
  total_price_pesos INTEGER NOT NULL CHECK (total_price_pesos > 0),
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439)
);

CREATE TABLE food_consumption_history (
  consumption_id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL CHECK (product_id > 0),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  hunger_before INTEGER NOT NULL CHECK (hunger_before BETWEEN 0 AND 100),
  hunger_after INTEGER NOT NULL CHECK (hunger_after BETWEEN 0 AND 100),
  hunger_restored INTEGER NOT NULL CHECK (hunger_restored BETWEEN 0 AND 100),
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439)
);

CREATE TABLE fishing_history (
  fishing_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  start_day INTEGER NOT NULL CHECK (start_day > 0),
  start_minutes INTEGER NOT NULL CHECK (start_minutes BETWEEN 0 AND 1439),
  end_day INTEGER NOT NULL CHECK (end_day >= start_day),
  end_minutes INTEGER NOT NULL CHECK (end_minutes BETWEEN 0 AND 1439),
  weather_id TEXT NOT NULL CHECK (weather_id IN ('SUNNY', 'CLOUDY', 'RAINY', 'STORMY')),
  outcome TEXT NOT NULL CHECK (outcome IN ('CAUGHT', 'NO_CATCH'))
);

CREATE TABLE cooking_history (
  cooking_id INTEGER PRIMARY KEY,
  recipe_id INTEGER NOT NULL CHECK (recipe_id BETWEEN 1 AND 3),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439),
  output_name TEXT NOT NULL
);

CREATE TABLE errand_history (
  errand_id INTEGER NOT NULL CHECK (errand_id > 0),
  event_id INTEGER NOT NULL CHECK (event_id > 0),
  event TEXT NOT NULL CHECK (event IN ('DISCOVERED', 'ACCEPTED', 'COMPLETED')),
  target_id INTEGER NOT NULL,
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439),
  PRIMARY KEY (errand_id, event_id)
);

CREATE TABLE sleep_history (
  sleep_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cost_pesos INTEGER NOT NULL CHECK (cost_pesos >= 0),
  start_day INTEGER NOT NULL CHECK (start_day > 0),
  start_minutes INTEGER NOT NULL CHECK (start_minutes BETWEEN 0 AND 1439),
  end_day INTEGER NOT NULL CHECK (end_day >= start_day),
  end_minutes INTEGER NOT NULL CHECK (end_minutes BETWEEN 0 AND 1439),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  health_before INTEGER NOT NULL CHECK (health_before BETWEEN 0 AND 100),
  health_after INTEGER NOT NULL CHECK (health_after BETWEEN 0 AND 100),
  hunger_before INTEGER NOT NULL CHECK (hunger_before BETWEEN 0 AND 100),
  hunger_after INTEGER NOT NULL CHECK (hunger_after BETWEEN 0 AND 100),
  energy_before INTEGER NOT NULL CHECK (energy_before BETWEEN 0 AND 100),
  energy_after INTEGER NOT NULL CHECK (energy_after BETWEEN 0 AND 100),
  illness_type_before TEXT,
  illness_type_after TEXT
);

CREATE TABLE player_illness (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  illness_type TEXT,
  severity TEXT,
  started_day INTEGER,
  started_minutes INTEGER,
  duration_minutes INTEGER,
  remaining_minutes INTEGER NOT NULL CHECK (remaining_minutes BETWEEN 0 AND 720),
  illness_risk_minutes INTEGER NOT NULL CHECK (illness_risk_minutes BETWEEN 0 AND 239),
  CHECK (
    (illness_type IS NULL AND severity IS NULL AND started_day IS NULL AND
      started_minutes IS NULL AND duration_minutes IS NULL AND remaining_minutes = 0) OR
    (illness_type IS NOT NULL AND severity IN ('mild', 'moderate') AND started_day > 0 AND
      started_minutes BETWEEN 0 AND 1439 AND duration_minutes > 0 AND
      remaining_minutes BETWEEN 1 AND duration_minutes)
  )
);

CREATE TABLE medical_treatments (
  treatment_id INTEGER PRIMARY KEY,
  treatment_name TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cost_pesos INTEGER NOT NULL CHECK (cost_pesos > 0),
  health_restore INTEGER NOT NULL CHECK (health_restore BETWEEN 0 AND 100),
  energy_restore INTEGER NOT NULL CHECK (energy_restore BETWEEN 0 AND 100),
  clears_illness INTEGER NOT NULL CHECK (clears_illness IN (0, 1))
);

CREATE TABLE treatment_history (
  treatment_id INTEGER NOT NULL REFERENCES medical_treatments(treatment_id),
  treatment_number INTEGER NOT NULL PRIMARY KEY,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cost_pesos INTEGER NOT NULL CHECK (cost_pesos > 0),
  health_before INTEGER NOT NULL CHECK (health_before BETWEEN 1 AND 100),
  health_after INTEGER NOT NULL CHECK (health_after BETWEEN 1 AND 100),
  energy_before INTEGER NOT NULL CHECK (energy_before BETWEEN 0 AND 100),
  energy_after INTEGER NOT NULL CHECK (energy_after BETWEEN 0 AND 100),
  illness_type_before TEXT,
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439)
);

CREATE TABLE jobs (
  job_id INTEGER PRIMARY KEY,
  job_name TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  wage_pesos INTEGER NOT NULL CHECK (wage_pesos > 0)
);

CREATE TABLE job_requirements (
  job_id INTEGER PRIMARY KEY REFERENCES jobs(job_id),
  minimum_energy INTEGER NOT NULL CHECK (minimum_energy BETWEEN 0 AND 100),
  max_sessions_per_day INTEGER NOT NULL CHECK (max_sessions_per_day > 0),
  shift_start_minute INTEGER NOT NULL CHECK (shift_start_minute BETWEEN 0 AND 1439),
  shift_end_minute INTEGER NOT NULL CHECK (shift_end_minute BETWEEN 1 AND 1440),
  CHECK (shift_end_minute > shift_start_minute)
);

CREATE TABLE employment_history (
  employment_id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  job_id INTEGER NOT NULL REFERENCES jobs(job_id),
  started_day INTEGER NOT NULL CHECK (started_day > 0),
  started_minutes INTEGER NOT NULL CHECK (started_minutes BETWEEN 0 AND 1439),
  ended_day INTEGER,
  ended_minutes INTEGER,
  UNIQUE (employment_id, job_id),
  CHECK (
    (ended_day IS NULL AND ended_minutes IS NULL) OR
    (ended_day >= started_day AND ended_minutes BETWEEN 0 AND 1439)
  )
);

CREATE TABLE player_employment (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  employment_id INTEGER NOT NULL UNIQUE REFERENCES employment_history(employment_id)
);

CREATE TABLE work_sessions (
  work_session_id INTEGER PRIMARY KEY,
  employment_id INTEGER NOT NULL,
  job_id INTEGER NOT NULL,
  work_day INTEGER NOT NULL CHECK (work_day > 0),
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  energy_before INTEGER NOT NULL CHECK (energy_before BETWEEN 0 AND 100),
  wage_pesos INTEGER NOT NULL CHECK (wage_pesos > 0),
  FOREIGN KEY (employment_id, job_id) REFERENCES employment_history(employment_id, job_id),
  UNIQUE (employment_id, work_day, start_minute),
  CHECK (end_minute > start_minute)
);

CREATE TABLE wage_payments (
  work_session_id INTEGER PRIMARY KEY REFERENCES work_sessions(work_session_id),
  amount_pesos INTEGER NOT NULL CHECK (amount_pesos > 0),
  paid_day INTEGER NOT NULL CHECK (paid_day > 0),
  paid_minutes INTEGER NOT NULL CHECK (paid_minutes BETWEEN 0 AND 1439)
);

CREATE TABLE game_clock (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  weather TEXT NOT NULL
);

CREATE TABLE player_safety (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  is_hiding INTEGER NOT NULL CHECK (is_hiding IN (0, 1)),
  hiding_location_id INTEGER REFERENCES locations(id),
  active_encounter_id INTEGER,
  active_location_id INTEGER REFERENCES locations(id),
  active_encounter_type TEXT,
  active_encounter_title TEXT,
  active_started_day INTEGER,
  active_started_minutes INTEGER,
  CHECK (
    (is_hiding = 0 AND hiding_location_id IS NULL) OR
    (is_hiding = 1 AND hiding_location_id IS NOT NULL)
  ),
  CHECK (
    (active_encounter_id IS NULL AND active_location_id IS NULL AND
      active_encounter_type IS NULL AND active_encounter_title IS NULL AND
      active_started_day IS NULL AND active_started_minutes IS NULL) OR
    (active_encounter_id IS NOT NULL AND active_location_id IS NOT NULL AND
      active_encounter_type IS NOT NULL AND active_encounter_title IS NOT NULL AND
      active_started_day > 0 AND active_started_minutes BETWEEN 0 AND 1439)
  )
);

CREATE TABLE danger_encounter_history (
  player_id INTEGER NOT NULL REFERENCES players(id),
  encounter_id INTEGER NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  encounter_type TEXT NOT NULL,
  title TEXT NOT NULL,
  started_day INTEGER NOT NULL CHECK (started_day > 0),
  started_minutes INTEGER NOT NULL CHECK (started_minutes BETWEEN 0 AND 1439),
  ended_day INTEGER,
  ended_minutes INTEGER,
  outcome TEXT NOT NULL CHECK (outcome IN ('active', 'left_area', 'avoided', 'exposed')),
  PRIMARY KEY (player_id, encounter_id),
  CHECK (
    (outcome = 'active' AND ended_day IS NULL AND ended_minutes IS NULL) OR
    (outcome != 'active' AND ended_day >= started_day AND ended_minutes BETWEEN 0 AND 1439)
  )
);

CREATE TABLE player_character_story_arcs (
  player_id INTEGER NOT NULL REFERENCES players(id),
  arc_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'HIDDEN', 'AVAILABLE', 'ACTIVE', 'COMPLETED', 'FAILED', 'ABANDONED'
  )),
  discovered_day INTEGER,
  discovered_minutes INTEGER,
  started_day INTEGER,
  started_minutes INTEGER,
  finished_day INTEGER,
  finished_minutes INTEGER,
  decision_id INTEGER,
  outcome TEXT,
  completion_applied INTEGER NOT NULL CHECK (completion_applied IN (0, 1)),
  PRIMARY KEY (player_id, arc_id)
);

CREATE TABLE player_character_story_objectives (
  player_id INTEGER NOT NULL,
  arc_id INTEGER NOT NULL,
  objective_id INTEGER NOT NULL,
  is_complete INTEGER NOT NULL CHECK (is_complete IN (0, 1)),
  PRIMARY KEY (player_id, arc_id, objective_id),
  FOREIGN KEY (player_id, arc_id)
    REFERENCES player_character_story_arcs(player_id, arc_id)
);

CREATE TABLE player_character_story_evidence (
  player_id INTEGER NOT NULL,
  arc_id INTEGER NOT NULL,
  evidence_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DISCOVERED', 'EXAMINED')),
  discovered_day INTEGER NOT NULL CHECK (discovered_day > 0),
  discovered_minutes INTEGER NOT NULL CHECK (discovered_minutes BETWEEN 0 AND 1439),
  examined_day INTEGER,
  examined_minutes INTEGER,
  PRIMARY KEY (player_id, evidence_id),
  FOREIGN KEY (player_id, arc_id)
    REFERENCES player_character_story_arcs(player_id, arc_id)
);

CREATE TABLE player_character_story_history (
  player_id INTEGER NOT NULL,
  arc_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  event TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439),
  PRIMARY KEY (player_id, arc_id, event_id),
  FOREIGN KEY (player_id, arc_id)
    REFERENCES player_character_story_arcs(player_id, arc_id)
);

CREATE TABLE story_flags (
  player_id INTEGER NOT NULL REFERENCES players(id),
  flag_name TEXT NOT NULL,
  flag_value INTEGER NOT NULL,
  PRIMARY KEY (player_id, flag_name)
);

CREATE TABLE gossip_catalog (
  gossip_id INTEGER PRIMARY KEY,
  source_resident_id INTEGER NOT NULL REFERENCES residents(id),
  subject_resident_id INTEGER REFERENCES residents(id),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  reliability TEXT NOT NULL CHECK (reliability IN ('LOW', 'MEDIUM', 'HIGH')),
  minimum_relationship INTEGER NOT NULL CHECK (minimum_relationship BETWEEN 0 AND 100),
  minimum_trust INTEGER NOT NULL CHECK (minimum_trust BETWEEN 0 AND 100)
);

CREATE TABLE player_relationships (
  player_id INTEGER NOT NULL REFERENCES players(id),
  resident_id INTEGER NOT NULL REFERENCES residents(id),
  relationship_score INTEGER NOT NULL CHECK (relationship_score BETWEEN 0 AND 100),
  trust INTEGER NOT NULL CHECK (trust BETWEEN 0 AND 100),
  friendship_status TEXT NOT NULL CHECK (
    friendship_status IN ('Stranger', 'Acquaintance', 'Friendly', 'Close Friend')
  ),
  last_interaction_day INTEGER CHECK (last_interaction_day > 0),
  last_relationship_gain_day INTEGER CHECK (last_relationship_gain_day > 0),
  PRIMARY KEY (player_id, resident_id)
);

CREATE TABLE relationship_discoveries (
  player_id INTEGER NOT NULL,
  resident_id INTEGER NOT NULL,
  gossip_id INTEGER NOT NULL REFERENCES gossip_catalog(gossip_id),
  PRIMARY KEY (player_id, resident_id, gossip_id),
  FOREIGN KEY (player_id, resident_id)
    REFERENCES player_relationships(player_id, resident_id)
);

CREATE TABLE player_gossip (
  player_id INTEGER NOT NULL REFERENCES players(id),
  gossip_id INTEGER NOT NULL REFERENCES gossip_catalog(gossip_id),
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('heard', 'questioned', 'verified', 'disproven')
  ),
  heard_day INTEGER NOT NULL CHECK (heard_day > 0),
  heard_minutes INTEGER NOT NULL CHECK (heard_minutes BETWEEN 0 AND 1439),
  last_updated_day INTEGER NOT NULL CHECK (last_updated_day > 0),
  last_updated_minutes INTEGER NOT NULL CHECK (last_updated_minutes BETWEEN 0 AND 1439),
  PRIMARY KEY (player_id, gossip_id)
);

CREATE TABLE gossip_questions (
  player_id INTEGER NOT NULL,
  gossip_id INTEGER NOT NULL,
  resident_id INTEGER NOT NULL REFERENCES residents(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('questioned', 'verified', 'disproven')),
  asked_day INTEGER NOT NULL CHECK (asked_day > 0),
  asked_minutes INTEGER NOT NULL CHECK (asked_minutes BETWEEN 0 AND 1439),
  PRIMARY KEY (player_id, gossip_id, resident_id),
  FOREIGN KEY (player_id, gossip_id)
    REFERENCES player_gossip(player_id, gossip_id)
);

CREATE TABLE social_history (
  player_id INTEGER NOT NULL REFERENCES players(id),
  social_event_id INTEGER NOT NULL,
  action_type TEXT NOT NULL CHECK (
    action_type IN (
      'TALK', 'DIALOGUE', 'EVENT_ACTIVITY',
      'LISTEN_GOSSIP', 'ASK_ABOUT', 'INVESTIGATE_GOSSIP',
      'MYSTERY_DECISION', 'MYSTERY_REVELATION', 'MYSTERY_TRUST_REPAIR',
      'ENDING_DECISION', 'ENDING_CONSEQUENCE', 'ENDING_EPILOGUE',
      'CHARACTER_ARC_DECISION', 'CHARACTER_ARC_CONSEQUENCE',
      'ERRAND_COMPLETE'
    )
  ),
  resident_id INTEGER REFERENCES residents(id),
  gossip_id INTEGER REFERENCES gossip_catalog(gossip_id),
  day INTEGER NOT NULL CHECK (day > 0),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1439),
  relationship_change INTEGER NOT NULL,
  trust_change INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  PRIMARY KEY (player_id, social_event_id)
);

CREATE INDEX residents_location_idx ON residents(location_id);
CREATE INDEX conversations_resident_idx ON conversations(resident_id);
CREATE INDEX quest_objectives_quest_idx ON quest_objectives(quest_id, sequence);
CREATE INDEX discoveries_player_idx ON discoveries(player_id, discovery_type);
CREATE INDEX social_history_player_idx ON social_history(player_id, social_event_id);
