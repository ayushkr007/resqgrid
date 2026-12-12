-- ResQGrid v1 initial schema.
-- Conventions: snake_case columns, times are INTEGER epoch milliseconds, ids are TEXT.
-- Every CHECK (col IN (...)) list must equal the matching enum in packages/contracts/src/enums.ts;
-- test/schema.test.ts fails if they drift.

-- ── geography ────────────────────────────────────────────────────────────────
CREATE TABLE districts (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  name_or TEXT NOT NULL
);

CREATE TABLE blocks (
  id          TEXT PRIMARY KEY,
  district_id TEXT NOT NULL REFERENCES districts(id),
  name        TEXT NOT NULL,
  name_or     TEXT NOT NULL
);
CREATE INDEX idx_blocks_district ON blocks(district_id);

CREATE TABLE gram_panchayats (
  id       TEXT PRIMARY KEY,
  block_id TEXT NOT NULL REFERENCES blocks(id),
  name     TEXT NOT NULL,
  name_or  TEXT NOT NULL
);
CREATE INDEX idx_gps_block ON gram_panchayats(block_id);

CREATE TABLE villages (
  id         TEXT PRIMARY KEY,
  gp_id      TEXT NOT NULL REFERENCES gram_panchayats(id),
  name       TEXT NOT NULL,
  name_or    TEXT NOT NULL,
  lat        REAL NOT NULL,
  lng        REAL NOT NULL,
  population INTEGER
);
CREATE INDEX idx_villages_gp ON villages(gp_id);

-- ── people ───────────────────────────────────────────────────────────────────
CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  identifier        TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  password_hash     TEXT NOT NULL,
  role              TEXT NOT NULL CHECK (role IN ('collector','deoc_officer','block_officer','volunteer','shelter_manager')),
  jurisdiction_type TEXT NOT NULL CHECK (jurisdiction_type IN ('district','block','gp','village')),
  jurisdiction_id   TEXT NOT NULL,
  created_at        INTEGER NOT NULL
);

CREATE TABLE citizens (
  id                  TEXT PRIMARY KEY,
  phone               TEXT NOT NULL UNIQUE,            -- +91XXXXXXXXXX
  name                TEXT,
  village_id          TEXT REFERENCES villages(id),
  lang                TEXT NOT NULL DEFAULT 'or' CHECK (lang IN ('or','en')),
  profile_json        TEXT NOT NULL DEFAULT '{}',
  created_via         TEXT NOT NULL CHECK (created_via IN ('otp','assisted')),
  verified_by_user_id TEXT REFERENCES users(id),
  created_at          INTEGER NOT NULL,
  last_login_at       INTEGER
);
CREATE INDEX idx_citizens_village ON citizens(village_id);

CREATE TABLE otp_requests (
  id          TEXT PRIMARY KEY,
  phone       TEXT NOT NULL,
  otp_hash    TEXT NOT NULL,                          -- bcrypt hash; the code itself is never stored
  expires_at  INTEGER NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  consumed_at INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_otp_phone_created ON otp_requests(phone, created_at);

-- ── alerts and guidance ──────────────────────────────────────────────────────
CREATE TABLE alerts (
  id             TEXT PRIMARY KEY,
  source         TEXT NOT NULL,
  severity       TEXT NOT NULL CHECK (severity IN ('advisory','watch','warning','severe')),
  title          TEXT NOT NULL,
  title_or       TEXT NOT NULL,
  original_text  TEXT NOT NULL,
  issued_at      INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','published','cancelled','superseded')),
  demo_simulated INTEGER NOT NULL DEFAULT 1 CHECK (demo_simulated = 1),
  created_by     TEXT NOT NULL REFERENCES users(id),
  approved_by    TEXT REFERENCES users(id),
  approved_at    INTEGER,
  published_at   INTEGER,
  cancel_reason  TEXT,
  created_at     INTEGER NOT NULL,
  CHECK (expires_at > issued_at)
);
CREATE INDEX idx_alerts_status ON alerts(status, published_at);

CREATE TABLE alert_targets (
  alert_id   TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL REFERENCES villages(id),
  PRIMARY KEY (alert_id, village_id)
);
CREATE INDEX idx_alert_targets_village ON alert_targets(village_id);

CREATE TABLE guidance_items (
  id          TEXT PRIMARY KEY,
  alert_id    TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  phase       TEXT NOT NULL CHECK (phase IN ('before','during','after')),
  profile_key TEXT NOT NULL CHECK (profile_key IN ('general','fisherfolk','farmer','elderly','disability','pregnant','children')),
  lang        TEXT NOT NULL CHECK (lang IN ('or','en')),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  audio_url   TEXT,
  ai_drafted  INTEGER NOT NULL DEFAULT 0 CHECK (ai_drafted IN (0, 1)),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at INTEGER
);
CREATE INDEX idx_guidance_alert ON guidance_items(alert_id);

-- ── acknowledgements ─────────────────────────────────────────────────────────
CREATE TABLE acknowledgements (
  id         TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL UNIQUE,
  alert_id   TEXT NOT NULL REFERENCES alerts(id),
  village_id TEXT NOT NULL REFERENCES villages(id),
  source     TEXT NOT NULL CHECK (source IN ('citizen','volunteer')),
  device_id  TEXT,
  citizen_id TEXT REFERENCES citizens(id),
  user_id    TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  UNIQUE (alert_id, device_id)                        -- one ack per phone per alert (NULLs allowed)
);
CREATE INDEX idx_ack_alert_village ON acknowledgements(alert_id, village_id);

-- ── SOS and tasks ────────────────────────────────────────────────────────────
CREATE TABLE sos_requests (
  id                 TEXT PRIMARY KEY,
  client_id          TEXT NOT NULL UNIQUE,
  source             TEXT NOT NULL CHECK (source IN ('citizen_app','citizen_guest','volunteer_assisted','phone_logged')),
  village_id         TEXT NOT NULL REFERENCES villages(id),
  citizen_id         TEXT REFERENCES citizens(id),
  device_id          TEXT,
  created_by_user_id TEXT REFERENCES users(id),
  callback_phone     TEXT,
  type               TEXT NOT NULL CHECK (type IN ('evacuation','medical','food_water','trapped','other')),
  people_count       INTEGER NOT NULL CHECK (people_count BETWEEN 1 AND 200),
  vulnerability_json TEXT NOT NULL DEFAULT '{}',
  lat                REAL,
  lng                REAL,
  note               TEXT,
  priority           TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
  status             TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','verified','assigned','in_progress','resolved','escalated','duplicate')),
  duplicate_of       TEXT REFERENCES sos_requests(id),
  escalated_to       TEXT CHECK (escalated_to IN ('collector','seoc')),
  escalation_reason  TEXT,
  created_at         INTEGER NOT NULL,
  received_at        INTEGER NOT NULL,
  verified_at        INTEGER,
  assigned_at        INTEGER,
  resolved_at        INTEGER
);
CREATE INDEX idx_sos_village_status ON sos_requests(village_id, status);
CREATE INDEX idx_sos_device ON sos_requests(device_id);
CREATE INDEX idx_sos_citizen ON sos_requests(citizen_id);

CREATE TABLE tasks (
  id               TEXT PRIMARY KEY,
  sos_id           TEXT REFERENCES sos_requests(id),
  village_id       TEXT NOT NULL REFERENCES villages(id),
  assignee_user_id TEXT NOT NULL REFERENCES users(id),
  assigned_by      TEXT NOT NULL REFERENCES users(id),
  title            TEXT NOT NULL,
  title_or         TEXT NOT NULL,
  priority         TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
  status           TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','accepted','on_the_way','reached','resolved','needs_help','escalated')),
  location_json    TEXT,
  outcome_note     TEXT,
  photo_url        TEXT,
  created_at       INTEGER NOT NULL,
  accepted_at      INTEGER,
  reached_at       INTEGER,
  resolved_at      INTEGER
);
CREATE INDEX idx_tasks_assignee_status ON tasks(assignee_user_id, status);
CREATE INDEX idx_tasks_sos ON tasks(sos_id);

-- ── shelters ─────────────────────────────────────────────────────────────────
-- No status column: status is always computed with computeShelterStatus() from contracts.
CREATE TABLE shelters (
  id               TEXT PRIMARY KEY,
  village_id       TEXT NOT NULL REFERENCES villages(id),
  manager_user_id  TEXT REFERENCES users(id),
  name             TEXT NOT NULL,
  name_or          TEXT NOT NULL,
  lat              REAL NOT NULL,
  lng              REAL NOT NULL,
  capacity         INTEGER NOT NULL CHECK (capacity > 0),
  occupancy        INTEGER NOT NULL DEFAULT 0 CHECK (occupancy >= 0 AND occupancy <= capacity),
  facilities_json  TEXT NOT NULL DEFAULT '{}',
  supplies_json    TEXT,
  readiness_json   TEXT,
  last_verified_at INTEGER
);
CREATE INDEX idx_shelters_village ON shelters(village_id);

CREATE TABLE shelter_updates (
  id             TEXT PRIMARY KEY,
  client_id      TEXT NOT NULL UNIQUE,
  shelter_id     TEXT NOT NULL REFERENCES shelters(id),
  by_user_id     TEXT NOT NULL REFERENCES users(id),
  occupancy      INTEGER NOT NULL CHECK (occupancy >= 0),
  supplies_json  TEXT NOT NULL,
  readiness_json TEXT NOT NULL,
  note           TEXT,
  created_at     INTEGER NOT NULL
);
CREATE INDEX idx_shelter_updates_shelter ON shelter_updates(shelter_id, created_at);

CREATE TABLE shelter_needs (
  id         TEXT PRIMARY KEY,
  shelter_id TEXT NOT NULL REFERENCES shelters(id),
  item       TEXT NOT NULL,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at INTEGER NOT NULL,
  closed_at  INTEGER
);
CREATE INDEX idx_shelter_needs_shelter ON shelter_needs(shelter_id, status);

-- ── audit ────────────────────────────────────────────────────────────────────
-- Append-only. No UPDATE or DELETE is ever issued against this table.
CREATE TABLE audit_log (
  id               TEXT PRIMARY KEY,
  actor_kind       TEXT NOT NULL CHECK (actor_kind IN ('staff','citizen','guest','system')),
  actor_user_id    TEXT REFERENCES users(id),
  actor_citizen_id TEXT REFERENCES citizens(id),
  actor_device_id  TEXT,
  action           TEXT NOT NULL,
  entity_type      TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  before_json      TEXT,
  after_json       TEXT,
  created_at       INTEGER NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id, created_at);
CREATE INDEX idx_audit_created ON audit_log(created_at);
