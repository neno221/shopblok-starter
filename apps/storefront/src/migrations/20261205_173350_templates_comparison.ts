import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "templates_comparison_rows" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar
  );
  
  CREATE TABLE "templates_comparison_rows_locales" (
  	"label" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "_templates_v_version_comparison_rows" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_templates_v_version_comparison_rows_locales" (
  	"label" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  ALTER TABLE "templates" ADD COLUMN "comparison_show_options" boolean DEFAULT true;
  ALTER TABLE "templates" ADD COLUMN "comparison_show_rating" boolean DEFAULT true;
  ALTER TABLE "_templates_v" ADD COLUMN "version_comparison_show_options" boolean DEFAULT true;
  ALTER TABLE "_templates_v" ADD COLUMN "version_comparison_show_rating" boolean DEFAULT true;
  ALTER TABLE "templates_comparison_rows" ADD CONSTRAINT "templates_comparison_rows_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."templates"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "templates_comparison_rows_locales" ADD CONSTRAINT "templates_comparison_rows_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."templates_comparison_rows"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_templates_v_version_comparison_rows" ADD CONSTRAINT "_templates_v_version_comparison_rows_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_templates_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_templates_v_version_comparison_rows_locales" ADD CONSTRAINT "_templates_v_version_comparison_rows_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_templates_v_version_comparison_rows"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "templates_comparison_rows_order_idx" ON "templates_comparison_rows" USING btree ("_order");
  CREATE INDEX "templates_comparison_rows_parent_id_idx" ON "templates_comparison_rows" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "templates_comparison_rows_locales_locale_parent_id_unique" ON "templates_comparison_rows_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "templates_comparison_rows_locales_parent_id_idx" ON "templates_comparison_rows_locales" USING btree ("_parent_id");
  CREATE INDEX "_templates_v_version_comparison_rows_order_idx" ON "_templates_v_version_comparison_rows" USING btree ("_order");
  CREATE INDEX "_templates_v_version_comparison_rows_parent_id_idx" ON "_templates_v_version_comparison_rows" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_templates_v_version_comparison_rows_locales_locale_parent_i" ON "_templates_v_version_comparison_rows_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_templates_v_version_comparison_rows_locales_parent_id_idx" ON "_templates_v_version_comparison_rows_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "templates_comparison_rows" CASCADE;
  DROP TABLE "templates_comparison_rows_locales" CASCADE;
  DROP TABLE "_templates_v_version_comparison_rows" CASCADE;
  DROP TABLE "_templates_v_version_comparison_rows_locales" CASCADE;
  ALTER TABLE "templates" DROP COLUMN "comparison_show_options";
  ALTER TABLE "templates" DROP COLUMN "comparison_show_rating";
  ALTER TABLE "_templates_v" DROP COLUMN "version_comparison_show_options";
  ALTER TABLE "_templates_v" DROP COLUMN "version_comparison_show_rating";`)
}
