ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'GUEST';
UPDATE "users" SET "role" = 'GUEST' WHERE "membership_status" = 'PENDING' AND "role" = 'MEMBER';
