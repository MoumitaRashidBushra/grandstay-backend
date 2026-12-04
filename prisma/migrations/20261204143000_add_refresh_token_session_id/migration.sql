-- One login keeps the same session id when its refresh token rotates.
ALTER TABLE "refresh_tokens" ADD COLUMN "session_id" UUID;

UPDATE "refresh_tokens"
SET "session_id" = gen_random_uuid()
WHERE "session_id" IS NULL;

ALTER TABLE "refresh_tokens" ALTER COLUMN "session_id" SET NOT NULL;

CREATE INDEX "refresh_tokens_session_id_idx" ON "refresh_tokens"("session_id");
