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
  environmental_state TEXT NOT NULL CHECK (
    environmental_state IN (
      'NORMAL', 'WORKING', 'RESTING', 'SHELTERING',
      'RETURNING_HOME', 'UNAVAILABLE'
    )
  ),
  is_available INTEGER NOT NULL CHECK (is_available IN (0, 1)),
  is_activity_available INTEGER NOT NULL CHECK (is_activity_available IN (0, 1)),
  is_sheltering INTEGER NOT NULL CHECK (is_sheltering IN (0, 1)),
  community_event TEXT
);

CREATE TABLE community_events (
  event_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  occurrence_day INTEGER NOT NULL,
  day_of_week INTEGER NOT NULL,
  start_minutes INTEGER NOT NULL,
  end_minutes INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'UPCOMING', 'ACTIVE', 'COMPLETED', 'MISSED', 'CANCELLED'
  )),
  minimum_energy INTEGER NOT NULL,
  participation_requirements TEXT NOT NULL,
  allowed_weather TEXT NOT NULL,
  is_participating INTEGER NOT NULL CHECK (is_participating IN (0, 1))
);

CREATE TABLE community_event_activities (
  activity_id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  energy_cost INTEGER NOT NULL,
  money_reward INTEGER NOT NULL,
  relationship_resident_id INTEGER,
  relationship_resident_name TEXT
);

CREATE TABLE community_event_roster (
  event_id INTEGER NOT NULL,
  occurrence_day INTEGER NOT NULL,
  resident_id INTEGER NOT NULL,
  resident_name TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  PRIMARY KEY (event_id, occurrence_day, resident_id)
);

CREATE TABLE my_event_history (
  event_id INTEGER NOT NULL,
  event_name TEXT NOT NULL,
  occurrence_day INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'MISSED', 'CANCELLED')),
  is_participating INTEGER NOT NULL CHECK (is_participating IN (0, 1)),
  joined_at_minutes INTEGER,
  completed_at_minutes INTEGER,
  completed_activity_ids TEXT NOT NULL,
  money_reward INTEGER NOT NULL,
  relationship_reward INTEGER NOT NULL,
  PRIMARY KEY (event_id, occurrence_day)
);

CREATE TABLE business_status (
  location_id INTEGER PRIMARY KEY,
  business_name TEXT NOT NULL,
  operating_hours TEXT NOT NULL,
  is_open INTEGER NOT NULL CHECK (is_open IN (0, 1)),
  status TEXT NOT NULL
);

CREATE TABLE location_safety (
  location_id INTEGER PRIMARY KEY,
  location_name TEXT NOT NULL,
  period TEXT NOT NULL,
  danger_level TEXT NOT NULL CHECK (danger_level IN ('SAFE', 'LOW', 'MODERATE', 'HIGH')),
  safe_to_enter INTEGER NOT NULL CHECK (safe_to_enter IN (0, 1)),
  is_indoor INTEGER NOT NULL CHECK (is_indoor IN (0, 1)),
  safe_at_night INTEGER NOT NULL CHECK (safe_at_night IN (0, 1)),
  is_illuminated INTEGER NOT NULL CHECK (is_illuminated IN (0, 1)),
  hiding_available INTEGER NOT NULL CHECK (hiding_available IN (0, 1)),
  is_currently_hiding INTEGER NOT NULL CHECK (is_currently_hiding IN (0, 1)),
  hiding_place TEXT,
  weather TEXT NOT NULL,
  weather_effect TEXT NOT NULL
);

CREATE TABLE available_hiding_places (
  location_id INTEGER PRIMARY KEY,
  location_name TEXT NOT NULL,
  hiding_place TEXT NOT NULL,
  is_current_location INTEGER NOT NULL CHECK (is_current_location IN (0, 1))
);

CREATE TABLE encounter_status (
  encounter_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  encounter_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  started_day INTEGER NOT NULL,
  started_minutes INTEGER NOT NULL,
  hiding_reduces_exposure INTEGER NOT NULL CHECK (hiding_reduces_exposure IN (0, 1)),
  time_to_resolution_minutes INTEGER NOT NULL
);

CREATE TABLE encounter_history (
  encounter_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  encounter_type TEXT NOT NULL,
  title TEXT NOT NULL,
  started_day INTEGER NOT NULL,
  started_minutes INTEGER NOT NULL,
  ended_day INTEGER,
  ended_minutes INTEGER,
  outcome TEXT NOT NULL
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

CREATE TABLE mystery_status (
  quest_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'LOCKED', 'AVAILABLE', 'ACTIVE', 'COMPLETED', 'FAILED', 'ABANDONED'
  )),
  outcome TEXT,
  chosen_route TEXT
);

CREATE TABLE mystery_objectives (
  objective_id INTEGER PRIMARY KEY,
  quest_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  is_optional INTEGER NOT NULL CHECK (is_optional IN (0, 1)),
  is_complete INTEGER NOT NULL CHECK (is_complete IN (0, 1))
);

CREATE TABLE my_mystery_evidence (
  evidence_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DISCOVERED', 'EXAMINED', 'VERIFIED', 'CONNECTED')),
  discovery_location_id INTEGER NOT NULL,
  discovered_day INTEGER NOT NULL,
  discovered_minutes INTEGER NOT NULL,
  related_evidence_ids TEXT NOT NULL
);

CREATE TABLE available_mystery_leads (
  evidence_id INTEGER PRIMARY KEY,
  lead TEXT NOT NULL
);

CREATE TABLE available_mystery_revelation_leads (
  revelation_id INTEGER PRIMARY KEY,
  lead TEXT NOT NULL
);

CREATE TABLE my_mystery_revelations (
  revelation_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  discovered_day INTEGER NOT NULL,
  discovered_minutes INTEGER NOT NULL,
  related_evidence_ids TEXT NOT NULL,
  related_resident_ids TEXT NOT NULL,
  related_decision_ids TEXT NOT NULL,
  consequences TEXT NOT NULL,
  interpretation TEXT
);

CREATE TABLE my_mystery_consequences (
  consequence_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACTIVE', 'RESOLVED')),
  scheduled_day INTEGER NOT NULL,
  activated_day INTEGER,
  resolved_day INTEGER
);

CREATE TABLE available_mystery_trust_actions (
  action_type TEXT NOT NULL CHECK (action_type = 'REPAIR_TRUST'),
  target_id INTEGER NOT NULL,
  lead TEXT NOT NULL,
  PRIMARY KEY (action_type, target_id)
);

CREATE TABLE available_mystery_connections (
  connection_id INTEGER PRIMARY KEY,
  description TEXT NOT NULL
);

CREATE TABLE available_mystery_decisions (
  choice_id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  location_id INTEGER NOT NULL
);

CREATE TABLE my_mystery_decisions (
  decision_id INTEGER PRIMARY KEY,
  choice_id INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL
);

CREATE TABLE available_mystery_endings (
  ending_id INTEGER PRIMARY KEY,
  choice_label TEXT NOT NULL,
  decision_context TEXT NOT NULL
);

CREATE TABLE my_mystery_ending (
  ending_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  outcome TEXT NOT NULL,
  consequences TEXT NOT NULL,
  final_choice_id INTEGER NOT NULL,
  reached_day INTEGER NOT NULL,
  reached_minutes INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('REACHED', 'VIEWED')),
  viewed_day INTEGER,
  viewed_minutes INTEGER
);

CREATE TABLE available_mystery_epilogue (
  ending_id INTEGER PRIMARY KEY,
  lead TEXT NOT NULL
);

CREATE TABLE my_mystery_epilogue (
  ending_id INTEGER PRIMARY KEY,
  epilogue TEXT NOT NULL
);

CREATE TABLE available_character_arcs (
  arc_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  lead TEXT NOT NULL,
  discovered_day INTEGER NOT NULL,
  discovered_minutes INTEGER NOT NULL
);

CREATE TABLE my_character_arcs (
  arc_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'AVAILABLE', 'ACTIVE', 'COMPLETED', 'FAILED', 'ABANDONED'
  )),
  description TEXT NOT NULL,
  discovered_day INTEGER NOT NULL,
  discovered_minutes INTEGER NOT NULL,
  started_day INTEGER,
  started_minutes INTEGER,
  finished_day INTEGER,
  finished_minutes INTEGER,
  decision_id INTEGER,
  decision_label TEXT,
  outcome TEXT
);

CREATE TABLE my_character_arc_objectives (
  arc_id INTEGER NOT NULL,
  objective_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  is_optional INTEGER NOT NULL CHECK (is_optional IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'COMPLETED')),
  PRIMARY KEY (arc_id, objective_id)
);

CREATE TABLE available_character_arc_objectives (
  arc_id INTEGER NOT NULL,
  objective_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  is_optional INTEGER NOT NULL CHECK (is_optional IN (0, 1)),
  PRIMARY KEY (arc_id, objective_id)
);

CREATE TABLE my_character_arc_evidence (
  evidence_id INTEGER PRIMARY KEY,
  arc_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DISCOVERED', 'EXAMINED')),
  location_id INTEGER NOT NULL,
  discovered_day INTEGER NOT NULL,
  discovered_minutes INTEGER NOT NULL,
  examined_day INTEGER,
  examined_minutes INTEGER
);

CREATE TABLE available_character_arc_evidence (
  evidence_id INTEGER PRIMARY KEY,
  arc_id INTEGER NOT NULL,
  lead TEXT NOT NULL
);

CREATE TABLE available_character_arc_decisions (
  decision_id INTEGER PRIMARY KEY,
  arc_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  context TEXT NOT NULL,
  location_id INTEGER NOT NULL
);

CREATE TABLE my_character_arc_history (
  arc_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  event TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY (arc_id, event_id)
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

CREATE TABLE available_fishing_spots (
  spot_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  description TEXT NOT NULL,
  is_current_location INTEGER NOT NULL CHECK (is_current_location IN (0, 1)),
  is_available INTEGER NOT NULL CHECK (is_available IN (0, 1)),
  reason TEXT NOT NULL
);

CREATE TABLE my_fishing_history (
  fishing_id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  start_day INTEGER NOT NULL,
  start_minutes INTEGER NOT NULL,
  end_day INTEGER NOT NULL,
  end_minutes INTEGER NOT NULL,
  weather_id TEXT NOT NULL,
  outcome TEXT NOT NULL
);

CREATE TABLE available_recipes (
  recipe_id INTEGER PRIMARY KEY,
  recipe_name TEXT NOT NULL,
  ingredients TEXT NOT NULL,
  output_name TEXT NOT NULL,
  food_id INTEGER NOT NULL,
  hunger_restore INTEGER NOT NULL,
  location_ids TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  energy_cost INTEGER NOT NULL
);

CREATE TABLE my_cooking_history (
  cooking_id INTEGER PRIMARY KEY,
  recipe_id INTEGER NOT NULL,
  recipe_name TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  output_name TEXT NOT NULL
);

CREATE TABLE available_errands (
  errand_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'ACTIVE')),
  giver_name TEXT NOT NULL,
  receiver_name TEXT NOT NULL,
  required_item TEXT NOT NULL,
  required_quantity INTEGER NOT NULL,
  accept_location_id INTEGER NOT NULL,
  delivery_location_id INTEGER NOT NULL,
  delivery_location TEXT NOT NULL,
  reward_pesos INTEGER NOT NULL
);

CREATE TABLE my_errand_history (
  errand_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  event TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY (errand_id, event_id)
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

CREATE TABLE life_backgrounds (
  background_id INTEGER PRIMARY KEY,
  background_name TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE available_life_backgrounds (
  background_id INTEGER PRIMARY KEY,
  background_name TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE current_life (
  character_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  background_id INTEGER NOT NULL,
  background_name TEXT NOT NULL,
  life_seed INTEGER NOT NULL,
  started_day INTEGER NOT NULL,
  current_day INTEGER NOT NULL,
  background_selection_open INTEGER NOT NULL CHECK (background_selection_open IN (0, 1)),
  community_focus_event_id INTEGER NOT NULL,
  community_focus_event TEXT NOT NULL,
  opening_contact_resident_id INTEGER NOT NULL,
  opening_contact_name TEXT NOT NULL,
  opening_conversation_heard INTEGER NOT NULL CHECK (opening_conversation_heard IN (0, 1))
);

CREATE TABLE life_opportunities (
  opportunity_type TEXT NOT NULL CHECK (opportunity_type IN ('INTRODUCTION', 'COMMUNITY_EVENT')),
  target_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  location_name TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (opportunity_type, target_id)
);

CREATE TABLE my_life_statistics (
  character_id TEXT NOT NULL,
  background_name TEXT NOT NULL,
  days_lived INTEGER NOT NULL,
  money_earned_pesos INTEGER NOT NULL,
  work_sessions_completed INTEGER NOT NULL,
  quests_completed INTEGER NOT NULL,
  community_events_attended INTEGER NOT NULL,
  mysteries_solved INTEGER NOT NULL,
  ending_id INTEGER,
  ending_title TEXT,
  major_discoveries INTEGER NOT NULL,
  important_decisions INTEGER NOT NULL
);

CREATE TABLE my_archived_lives (
  archive_id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  background_name TEXT NOT NULL,
  outcome TEXT NOT NULL,
  days_lived INTEGER NOT NULL,
  archived_at TEXT,
  money_earned_pesos INTEGER NOT NULL,
  work_sessions_completed INTEGER NOT NULL,
  quests_completed INTEGER NOT NULL,
  community_events_attended INTEGER NOT NULL,
  ending_id INTEGER,
  ending_title TEXT,
  mysteries_solved INTEGER NOT NULL,
  major_discoveries INTEGER NOT NULL,
  important_decisions INTEGER NOT NULL
);

CREATE TABLE my_archived_life_decisions (
  character_id TEXT NOT NULL,
  decision_type TEXT NOT NULL,
  decision_id INTEGER NOT NULL,
  decision_label TEXT NOT NULL,
  outcome TEXT,
  day INTEGER,
  minutes INTEGER
);

CREATE TABLE lifetime_statistics (
  lives_created INTEGER NOT NULL,
  archived_lives INTEGER NOT NULL,
  money_earned_pesos INTEGER NOT NULL,
  work_sessions_completed INTEGER NOT NULL,
  quests_completed INTEGER NOT NULL,
  community_events_attended INTEGER NOT NULL,
  mysteries_solved INTEGER NOT NULL,
  different_endings_reached INTEGER NOT NULL
);

