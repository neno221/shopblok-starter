import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_reviews_policy_type" AS ENUM('reference', 'custom');
  CREATE TYPE "public"."enum__site_settings_v_version_reviews_policy_type" AS ENUM('reference', 'custom');
  CREATE TABLE "site_settings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"pages_id" integer
  );
  
  CREATE TABLE "_site_settings_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"pages_id" integer
  );
  
  ALTER TABLE "site_settings" ADD COLUMN "features_reviews" boolean DEFAULT true;
  ALTER TABLE "site_settings" ADD COLUMN "features_wishlist" boolean DEFAULT true;
  ALTER TABLE "site_settings" ADD COLUMN "features_compare" boolean DEFAULT true;
  ALTER TABLE "site_settings" ADD COLUMN "reviews_policy_type" "enum_site_settings_reviews_policy_type" DEFAULT 'reference';
  ALTER TABLE "site_settings" ADD COLUMN "reviews_policy_url" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "reviews_policy_new_tab" boolean;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_features_reviews" boolean DEFAULT true;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_features_wishlist" boolean DEFAULT true;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_features_compare" boolean DEFAULT true;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_reviews_policy_type" "enum__site_settings_v_version_reviews_policy_type" DEFAULT 'reference';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_reviews_policy_url" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_reviews_policy_new_tab" boolean;
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "site_settings_rels_order_idx" ON "site_settings_rels" USING btree ("order");
  CREATE INDEX "site_settings_rels_parent_idx" ON "site_settings_rels" USING btree ("parent_id");
  CREATE INDEX "site_settings_rels_path_idx" ON "site_settings_rels" USING btree ("path");
  CREATE INDEX "site_settings_rels_pages_id_idx" ON "site_settings_rels" USING btree ("pages_id");
  CREATE INDEX "_site_settings_v_rels_order_idx" ON "_site_settings_v_rels" USING btree ("order");
  CREATE INDEX "_site_settings_v_rels_parent_idx" ON "_site_settings_v_rels" USING btree ("parent_id");
  CREATE INDEX "_site_settings_v_rels_path_idx" ON "_site_settings_v_rels" USING btree ("path");
  CREATE INDEX "_site_settings_v_rels_pages_id_idx" ON "_site_settings_v_rels" USING btree ("pages_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "site_settings_rels" CASCADE;
  DROP TABLE "_site_settings_v_rels" CASCADE;
  ALTER TABLE "site_settings" DROP COLUMN "features_reviews";
  ALTER TABLE "site_settings" DROP COLUMN "features_wishlist";
  ALTER TABLE "site_settings" DROP COLUMN "features_compare";
  ALTER TABLE "site_settings" DROP COLUMN "reviews_policy_type";
  ALTER TABLE "site_settings" DROP COLUMN "reviews_policy_url";
  ALTER TABLE "site_settings" DROP COLUMN "reviews_policy_new_tab";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_features_reviews";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_features_wishlist";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_features_compare";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_reviews_policy_type";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_reviews_policy_url";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_reviews_policy_new_tab";
  DROP TYPE "public"."enum_site_settings_reviews_policy_type";
  DROP TYPE "public"."enum__site_settings_v_version_reviews_policy_type";`)
}
