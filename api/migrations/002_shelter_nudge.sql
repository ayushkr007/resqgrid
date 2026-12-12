-- Phase 5: "Ask manager to update". When the control room last asked; NULL = never.
-- The UI shows a request as outstanding while last_nudged_at > last_verified_at.
ALTER TABLE shelters ADD COLUMN last_nudged_at INTEGER;
