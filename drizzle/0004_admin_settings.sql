ALTER TABLE "chat_quota" ADD COLUMN IF NOT EXISTS "questions_used" integer DEFAULT 1 NOT NULL;
ALTER TABLE "chat_quota" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;

CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
