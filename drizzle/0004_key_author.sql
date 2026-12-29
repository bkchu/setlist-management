ALTER TABLE "setlist_songs" ADD COLUMN "previous_key" text;--> statement-breakpoint
ALTER TABLE "setlist_songs" ADD COLUMN "key_set_by" uuid;--> statement-breakpoint
ALTER TABLE "setlist_songs" ADD COLUMN "key_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "setlist_songs" ADD CONSTRAINT "setlist_songs_key_set_by_user_id_fk" FOREIGN KEY ("key_set_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;