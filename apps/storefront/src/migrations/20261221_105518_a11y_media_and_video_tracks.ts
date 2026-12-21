import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum_pages_blocks_video_2_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum__pages_v_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum__pages_v_blocks_video_2_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum_products_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum_categories_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum_collections_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum_templates_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TYPE "public"."enum__templates_v_blocks_video_descriptions_language" AS ENUM('en', 'bg', 'hr', 'cs', 'da', 'nl', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'ga', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'nb', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'th', 'vi', 'id', 'ms', 'tl', 'zh', 'ja', 'ko', 'ka', 'mn');
  CREATE TABLE "pages_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_pages_blocks_video_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "pages_blocks_video_2_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_pages_blocks_video_2_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "_pages_v_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"language" "enum__pages_v_blocks_video_descriptions_language",
  	"file_id" integer,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_video_2_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"language" "enum__pages_v_blocks_video_2_descriptions_language",
  	"file_id" integer,
  	"_uuid" varchar
  );
  
  CREATE TABLE "products_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_products_blocks_video_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "categories_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_categories_blocks_video_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "collections_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_collections_blocks_video_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "templates_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"language" "enum_templates_blocks_video_descriptions_language",
  	"file_id" integer
  );
  
  CREATE TABLE "_templates_v_blocks_video_descriptions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"language" "enum__templates_v_blocks_video_descriptions_language",
  	"file_id" integer,
  	"_uuid" varchar
  );
  
  ALTER TABLE "media_locales" ALTER COLUMN "alt" DROP NOT NULL;
  ALTER TABLE "media" ADD COLUMN "decorative" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "pages_blocks_video_2" ADD COLUMN "transcript" varchar;
  ALTER TABLE "_pages_v_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "_pages_v_blocks_video_2" ADD COLUMN "transcript" varchar;
  ALTER TABLE "products_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "categories_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "collections_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "templates_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "_templates_v_blocks_video_locales" ADD COLUMN "transcript" varchar;
  ALTER TABLE "pages_blocks_video_descriptions" ADD CONSTRAINT "pages_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_video_descriptions" ADD CONSTRAINT "pages_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_video_2_descriptions" ADD CONSTRAINT "pages_blocks_video_2_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_video_2_descriptions" ADD CONSTRAINT "pages_blocks_video_2_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_video_2"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_video_descriptions" ADD CONSTRAINT "_pages_v_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_video_descriptions" ADD CONSTRAINT "_pages_v_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_video_2_descriptions" ADD CONSTRAINT "_pages_v_blocks_video_2_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_video_2_descriptions" ADD CONSTRAINT "_pages_v_blocks_video_2_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_video_2"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "products_blocks_video_descriptions" ADD CONSTRAINT "products_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_blocks_video_descriptions" ADD CONSTRAINT "products_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "categories_blocks_video_descriptions" ADD CONSTRAINT "categories_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories_blocks_video_descriptions" ADD CONSTRAINT "categories_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."categories_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "collections_blocks_video_descriptions" ADD CONSTRAINT "collections_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "collections_blocks_video_descriptions" ADD CONSTRAINT "collections_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."collections_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "templates_blocks_video_descriptions" ADD CONSTRAINT "templates_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "templates_blocks_video_descriptions" ADD CONSTRAINT "templates_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."templates_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_templates_v_blocks_video_descriptions" ADD CONSTRAINT "_templates_v_blocks_video_descriptions_file_id_media_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_templates_v_blocks_video_descriptions" ADD CONSTRAINT "_templates_v_blocks_video_descriptions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_templates_v_blocks_video"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_video_descriptions_order_idx" ON "pages_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "pages_blocks_video_descriptions_parent_id_idx" ON "pages_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_video_descriptions_file_idx" ON "pages_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "pages_blocks_video_2_descriptions_order_idx" ON "pages_blocks_video_2_descriptions" USING btree ("_order");
  CREATE INDEX "pages_blocks_video_2_descriptions_parent_id_idx" ON "pages_blocks_video_2_descriptions" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_video_2_descriptions_locale_idx" ON "pages_blocks_video_2_descriptions" USING btree ("_locale");
  CREATE INDEX "pages_blocks_video_2_descriptions_file_idx" ON "pages_blocks_video_2_descriptions" USING btree ("file_id");
  CREATE INDEX "_pages_v_blocks_video_descriptions_order_idx" ON "_pages_v_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_video_descriptions_parent_id_idx" ON "_pages_v_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_video_descriptions_file_idx" ON "_pages_v_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "_pages_v_blocks_video_2_descriptions_order_idx" ON "_pages_v_blocks_video_2_descriptions" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_video_2_descriptions_parent_id_idx" ON "_pages_v_blocks_video_2_descriptions" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_video_2_descriptions_locale_idx" ON "_pages_v_blocks_video_2_descriptions" USING btree ("_locale");
  CREATE INDEX "_pages_v_blocks_video_2_descriptions_file_idx" ON "_pages_v_blocks_video_2_descriptions" USING btree ("file_id");
  CREATE INDEX "products_blocks_video_descriptions_order_idx" ON "products_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "products_blocks_video_descriptions_parent_id_idx" ON "products_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "products_blocks_video_descriptions_file_idx" ON "products_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "categories_blocks_video_descriptions_order_idx" ON "categories_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "categories_blocks_video_descriptions_parent_id_idx" ON "categories_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "categories_blocks_video_descriptions_file_idx" ON "categories_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "collections_blocks_video_descriptions_order_idx" ON "collections_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "collections_blocks_video_descriptions_parent_id_idx" ON "collections_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "collections_blocks_video_descriptions_file_idx" ON "collections_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "templates_blocks_video_descriptions_order_idx" ON "templates_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "templates_blocks_video_descriptions_parent_id_idx" ON "templates_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "templates_blocks_video_descriptions_file_idx" ON "templates_blocks_video_descriptions" USING btree ("file_id");
  CREATE INDEX "_templates_v_blocks_video_descriptions_order_idx" ON "_templates_v_blocks_video_descriptions" USING btree ("_order");
  CREATE INDEX "_templates_v_blocks_video_descriptions_parent_id_idx" ON "_templates_v_blocks_video_descriptions" USING btree ("_parent_id");
  CREATE INDEX "_templates_v_blocks_video_descriptions_file_idx" ON "_templates_v_blocks_video_descriptions" USING btree ("file_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_video_2_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_video_2_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "products_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "categories_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "collections_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "templates_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_templates_v_blocks_video_descriptions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pages_blocks_video_descriptions" CASCADE;
  DROP TABLE "pages_blocks_video_2_descriptions" CASCADE;
  DROP TABLE "_pages_v_blocks_video_descriptions" CASCADE;
  DROP TABLE "_pages_v_blocks_video_2_descriptions" CASCADE;
  DROP TABLE "products_blocks_video_descriptions" CASCADE;
  DROP TABLE "categories_blocks_video_descriptions" CASCADE;
  DROP TABLE "collections_blocks_video_descriptions" CASCADE;
  DROP TABLE "templates_blocks_video_descriptions" CASCADE;
  DROP TABLE "_templates_v_blocks_video_descriptions" CASCADE;
  ALTER TABLE "media_locales" ALTER COLUMN "alt" SET NOT NULL;
  ALTER TABLE "media" DROP COLUMN "decorative";
  ALTER TABLE "pages_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "pages_blocks_video_2" DROP COLUMN "transcript";
  ALTER TABLE "_pages_v_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "_pages_v_blocks_video_2" DROP COLUMN "transcript";
  ALTER TABLE "products_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "categories_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "collections_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "templates_blocks_video_locales" DROP COLUMN "transcript";
  ALTER TABLE "_templates_v_blocks_video_locales" DROP COLUMN "transcript";
  DROP TYPE "public"."enum_pages_blocks_video_descriptions_language";
  DROP TYPE "public"."enum_pages_blocks_video_2_descriptions_language";
  DROP TYPE "public"."enum__pages_v_blocks_video_descriptions_language";
  DROP TYPE "public"."enum__pages_v_blocks_video_2_descriptions_language";
  DROP TYPE "public"."enum_products_blocks_video_descriptions_language";
  DROP TYPE "public"."enum_categories_blocks_video_descriptions_language";
  DROP TYPE "public"."enum_collections_blocks_video_descriptions_language";
  DROP TYPE "public"."enum_templates_blocks_video_descriptions_language";
  DROP TYPE "public"."enum__templates_v_blocks_video_descriptions_language";`)
}
