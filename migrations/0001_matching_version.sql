-- Forward-only expansion for existing deployments; apply once before deploying matching refreshes.
-- This repository has no tracked Drizzle migration baseline, so execute this asset
-- against the existing database rather than running db:migrate as a fresh baseline.
-- Existing rows deliberately remain NULL and refresh lazily on their next read.
-- Application rollback may leave this nullable column in place.
ALTER TABLE songs ADD COLUMN matching_version INTEGER;
