CREATE TABLE "chart_ink_strokes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"song_file_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"setlist_id" uuid,
	"tool" text NOT NULL,
	"color" text NOT NULL,
	"size" real NOT NULL,
	"opacity" real NOT NULL,
	"has_pressure" boolean NOT NULL,
	"points" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chart_ink_strokes" ADD CONSTRAINT "chart_ink_strokes_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_ink_strokes" ADD CONSTRAINT "chart_ink_strokes_song_file_id_song_files_id_fk" FOREIGN KEY ("song_file_id") REFERENCES "public"."song_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_ink_strokes" ADD CONSTRAINT "chart_ink_strokes_setlist_id_setlists_id_fk" FOREIGN KEY ("setlist_id") REFERENCES "public"."setlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_ink_strokes" ADD CONSTRAINT "chart_ink_strokes_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chart_ink_strokes_song_file_id_idx" ON "chart_ink_strokes" USING btree ("song_file_id");--> statement-breakpoint
CREATE INDEX "chart_ink_strokes_setlist_id_idx" ON "chart_ink_strokes" USING btree ("setlist_id");