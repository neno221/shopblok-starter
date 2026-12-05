import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum_pages_blocks_testimonials_2_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum__pages_v_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum__pages_v_blocks_testimonials_2_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum_products_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum_categories_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum_collections_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum_templates_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  CREATE TYPE "public"."enum__templates_v_blocks_testimonials_src" AS ENUM('manual', 'reviews');
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "source" "enum_pages_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "source" "enum_pages_blocks_testimonials_2_src" DEFAULT 'manual';
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "product_id" integer;
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "category_id" integer;
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "collection_id" integer;
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "pages_blocks_testimonials_2" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "source" "enum__pages_v_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "source" "enum__pages_v_blocks_testimonials_2_src" DEFAULT 'manual';
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "product_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "category_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "collection_id" integer;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "source" "enum_products_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "products_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "source" "enum_categories_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "categories_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "source" "enum_collections_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "collections_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "source" "enum_templates_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "templates_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "source" "enum__templates_v_blocks_testimonials_src" DEFAULT 'manual';
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "product_id" integer;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "category_id" integer;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "collection_id" integer;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "min_rating" numeric DEFAULT 4;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD COLUMN "limit" numeric DEFAULT 6;
  ALTER TABLE "pages_blocks_testimonials" ADD CONSTRAINT "pages_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_testimonials" ADD CONSTRAINT "pages_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_testimonials" ADD CONSTRAINT "pages_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_testimonials_2" ADD CONSTRAINT "pages_blocks_testimonials_2_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_testimonials_2" ADD CONSTRAINT "pages_blocks_testimonials_2_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_testimonials_2" ADD CONSTRAINT "pages_blocks_testimonials_2_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD CONSTRAINT "_pages_v_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD CONSTRAINT "_pages_v_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD CONSTRAINT "_pages_v_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD CONSTRAINT "_pages_v_blocks_testimonials_2_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD CONSTRAINT "_pages_v_blocks_testimonials_2_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_testimonials_2" ADD CONSTRAINT "_pages_v_blocks_testimonials_2_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_blocks_testimonials" ADD CONSTRAINT "products_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_blocks_testimonials" ADD CONSTRAINT "products_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_blocks_testimonials" ADD CONSTRAINT "products_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories_blocks_testimonials" ADD CONSTRAINT "categories_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories_blocks_testimonials" ADD CONSTRAINT "categories_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories_blocks_testimonials" ADD CONSTRAINT "categories_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "collections_blocks_testimonials" ADD CONSTRAINT "collections_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "collections_blocks_testimonials" ADD CONSTRAINT "collections_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "collections_blocks_testimonials" ADD CONSTRAINT "collections_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "templates_blocks_testimonials" ADD CONSTRAINT "templates_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "templates_blocks_testimonials" ADD CONSTRAINT "templates_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "templates_blocks_testimonials" ADD CONSTRAINT "templates_blocks_testimonials_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD CONSTRAINT "_templates_v_blocks_testimonials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD CONSTRAINT "_templates_v_blocks_testimonials_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_templates_v_blocks_testimonials" ADD CONSTRAINT "_templates_v_blocks_testimonials_collection_id_coll_99f8e5d3_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_blocks_testimonials_product_idx" ON "pages_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "pages_blocks_testimonials_category_idx" ON "pages_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "pages_blocks_testimonials_collection_idx" ON "pages_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "pages_blocks_testimonials_2_product_idx" ON "pages_blocks_testimonials_2" USING btree ("product_id");
  CREATE INDEX "pages_blocks_testimonials_2_category_idx" ON "pages_blocks_testimonials_2" USING btree ("category_id");
  CREATE INDEX "pages_blocks_testimonials_2_collection_idx" ON "pages_blocks_testimonials_2" USING btree ("collection_id");
  CREATE INDEX "_pages_v_blocks_testimonials_product_idx" ON "_pages_v_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "_pages_v_blocks_testimonials_category_idx" ON "_pages_v_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "_pages_v_blocks_testimonials_collection_idx" ON "_pages_v_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "_pages_v_blocks_testimonials_2_product_idx" ON "_pages_v_blocks_testimonials_2" USING btree ("product_id");
  CREATE INDEX "_pages_v_blocks_testimonials_2_category_idx" ON "_pages_v_blocks_testimonials_2" USING btree ("category_id");
  CREATE INDEX "_pages_v_blocks_testimonials_2_collection_idx" ON "_pages_v_blocks_testimonials_2" USING btree ("collection_id");
  CREATE INDEX "products_blocks_testimonials_product_idx" ON "products_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "products_blocks_testimonials_category_idx" ON "products_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "products_blocks_testimonials_collection_idx" ON "products_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "categories_blocks_testimonials_product_idx" ON "categories_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "categories_blocks_testimonials_category_idx" ON "categories_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "categories_blocks_testimonials_collection_idx" ON "categories_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "collections_blocks_testimonials_product_idx" ON "collections_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "collections_blocks_testimonials_category_idx" ON "collections_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "collections_blocks_testimonials_collection_idx" ON "collections_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "templates_blocks_testimonials_product_idx" ON "templates_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "templates_blocks_testimonials_category_idx" ON "templates_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "templates_blocks_testimonials_collection_idx" ON "templates_blocks_testimonials" USING btree ("collection_id");
  CREATE INDEX "_templates_v_blocks_testimonials_product_idx" ON "_templates_v_blocks_testimonials" USING btree ("product_id");
  CREATE INDEX "_templates_v_blocks_testimonials_category_idx" ON "_templates_v_blocks_testimonials" USING btree ("category_id");
  CREATE INDEX "_templates_v_blocks_testimonials_collection_idx" ON "_templates_v_blocks_testimonials" USING btree ("collection_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_testimonials" DROP CONSTRAINT "pages_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "pages_blocks_testimonials" DROP CONSTRAINT "pages_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "pages_blocks_testimonials" DROP CONSTRAINT "pages_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "pages_blocks_testimonials_2" DROP CONSTRAINT "pages_blocks_testimonials_2_product_id_products_id_fk";
  
  ALTER TABLE "pages_blocks_testimonials_2" DROP CONSTRAINT "pages_blocks_testimonials_2_category_id_categories_id_fk";
  
  ALTER TABLE "pages_blocks_testimonials_2" DROP CONSTRAINT "pages_blocks_testimonials_2_collection_id_collections_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials" DROP CONSTRAINT "_pages_v_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials" DROP CONSTRAINT "_pages_v_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials" DROP CONSTRAINT "_pages_v_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP CONSTRAINT "_pages_v_blocks_testimonials_2_product_id_products_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP CONSTRAINT "_pages_v_blocks_testimonials_2_category_id_categories_id_fk";
  
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP CONSTRAINT "_pages_v_blocks_testimonials_2_collection_id_collections_id_fk";
  
  ALTER TABLE "products_blocks_testimonials" DROP CONSTRAINT "products_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "products_blocks_testimonials" DROP CONSTRAINT "products_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "products_blocks_testimonials" DROP CONSTRAINT "products_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "categories_blocks_testimonials" DROP CONSTRAINT "categories_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "categories_blocks_testimonials" DROP CONSTRAINT "categories_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "categories_blocks_testimonials" DROP CONSTRAINT "categories_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "collections_blocks_testimonials" DROP CONSTRAINT "collections_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "collections_blocks_testimonials" DROP CONSTRAINT "collections_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "collections_blocks_testimonials" DROP CONSTRAINT "collections_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "templates_blocks_testimonials" DROP CONSTRAINT "templates_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "templates_blocks_testimonials" DROP CONSTRAINT "templates_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "templates_blocks_testimonials" DROP CONSTRAINT "templates_blocks_testimonials_collection_id_collections_id_fk";
  
  ALTER TABLE "_templates_v_blocks_testimonials" DROP CONSTRAINT "_templates_v_blocks_testimonials_product_id_products_id_fk";
  
  ALTER TABLE "_templates_v_blocks_testimonials" DROP CONSTRAINT "_templates_v_blocks_testimonials_category_id_categories_id_fk";
  
  ALTER TABLE "_templates_v_blocks_testimonials" DROP CONSTRAINT "_templates_v_blocks_testimonials_collection_id_coll_99f8e5d3_fk";
  
  DROP INDEX "pages_blocks_testimonials_product_idx";
  DROP INDEX "pages_blocks_testimonials_category_idx";
  DROP INDEX "pages_blocks_testimonials_collection_idx";
  DROP INDEX "pages_blocks_testimonials_2_product_idx";
  DROP INDEX "pages_blocks_testimonials_2_category_idx";
  DROP INDEX "pages_blocks_testimonials_2_collection_idx";
  DROP INDEX "_pages_v_blocks_testimonials_product_idx";
  DROP INDEX "_pages_v_blocks_testimonials_category_idx";
  DROP INDEX "_pages_v_blocks_testimonials_collection_idx";
  DROP INDEX "_pages_v_blocks_testimonials_2_product_idx";
  DROP INDEX "_pages_v_blocks_testimonials_2_category_idx";
  DROP INDEX "_pages_v_blocks_testimonials_2_collection_idx";
  DROP INDEX "products_blocks_testimonials_product_idx";
  DROP INDEX "products_blocks_testimonials_category_idx";
  DROP INDEX "products_blocks_testimonials_collection_idx";
  DROP INDEX "categories_blocks_testimonials_product_idx";
  DROP INDEX "categories_blocks_testimonials_category_idx";
  DROP INDEX "categories_blocks_testimonials_collection_idx";
  DROP INDEX "collections_blocks_testimonials_product_idx";
  DROP INDEX "collections_blocks_testimonials_category_idx";
  DROP INDEX "collections_blocks_testimonials_collection_idx";
  DROP INDEX "templates_blocks_testimonials_product_idx";
  DROP INDEX "templates_blocks_testimonials_category_idx";
  DROP INDEX "templates_blocks_testimonials_collection_idx";
  DROP INDEX "_templates_v_blocks_testimonials_product_idx";
  DROP INDEX "_templates_v_blocks_testimonials_category_idx";
  DROP INDEX "_templates_v_blocks_testimonials_collection_idx";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "source";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "product_id";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "category_id";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "collection_id";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "min_rating";
  ALTER TABLE "pages_blocks_testimonials_2" DROP COLUMN "limit";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "source";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "product_id";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "category_id";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "collection_id";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "min_rating";
  ALTER TABLE "_pages_v_blocks_testimonials_2" DROP COLUMN "limit";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "products_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "categories_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "collections_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "templates_blocks_testimonials" DROP COLUMN "limit";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "source";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "product_id";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "category_id";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "collection_id";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "min_rating";
  ALTER TABLE "_templates_v_blocks_testimonials" DROP COLUMN "limit";
  DROP TYPE "public"."enum_pages_blocks_testimonials_src";
  DROP TYPE "public"."enum_pages_blocks_testimonials_2_src";
  DROP TYPE "public"."enum__pages_v_blocks_testimonials_src";
  DROP TYPE "public"."enum__pages_v_blocks_testimonials_2_src";
  DROP TYPE "public"."enum_products_blocks_testimonials_src";
  DROP TYPE "public"."enum_categories_blocks_testimonials_src";
  DROP TYPE "public"."enum_collections_blocks_testimonials_src";
  DROP TYPE "public"."enum_templates_blocks_testimonials_src";
  DROP TYPE "public"."enum__templates_v_blocks_testimonials_src";`)
}
