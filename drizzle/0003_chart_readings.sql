CREATE TABLE "chart_reading_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by" uuid,
	"model" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chart_readings" (
	"song_file_id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"status" text NOT NULL,
	"musical_key" text,
	"unsure_count" integer DEFAULT 0 NOT NULL,
	"needs_key_check" boolean DEFAULT false NOT NULL,
	"page_count" integer NOT NULL,
	"pages" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chart_reading_calls" ADD CONSTRAINT "chart_reading_calls_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_reading_calls" ADD CONSTRAINT "chart_reading_calls_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_readings" ADD CONSTRAINT "chart_readings_song_file_id_song_files_id_fk" FOREIGN KEY ("song_file_id") REFERENCES "public"."song_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chart_reading_calls_created_at_idx" ON "chart_reading_calls" USING btree ("created_at");