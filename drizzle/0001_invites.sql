CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"email" text,
	"name" text,
	"token_hash" text NOT NULL,
	"token" text,
	"role" text DEFAULT 'member' NOT NULL,
	"created_by" uuid NOT NULL,
	"via_link_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	CONSTRAINT "invites_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invites_kind_shape" CHECK ((kind = 'email' AND email IS NOT NULL AND token IS NULL AND expires_at IS NOT NULL) OR (kind = 'link' AND email IS NULL AND token IS NOT NULL AND expires_at IS NULL))
);
--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_via_link_id_invites_id_fk" FOREIGN KEY ("via_link_id") REFERENCES "public"."invites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invites_one_link_per_organization" ON "invites" USING btree ("organization_id") WHERE kind = 'link';--> statement-breakpoint
CREATE UNIQUE INDEX "invites_one_pending_email" ON "invites" USING btree ("organization_id","email") WHERE kind = 'email' AND accepted_at IS NULL;--> statement-breakpoint
CREATE INDEX "invites_via_link_id_idx" ON "invites" USING btree ("via_link_id");