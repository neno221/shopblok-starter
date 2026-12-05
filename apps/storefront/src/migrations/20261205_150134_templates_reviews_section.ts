import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_templates_product_page_reviews" AS ENUM('standard', 'cards');
  CREATE TYPE "public"."enum__templates_v_version_product_page_reviews" AS ENUM('standard', 'cards');
  ALTER TABLE "templates" ADD COLUMN "product_page_reviews" "enum_templates_product_page_reviews" DEFAULT 'standard';
  ALTER TABLE "_templates_v" ADD COLUMN "version_product_page_reviews" "enum__templates_v_version_product_page_reviews" DEFAULT 'standard';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "templates" DROP COLUMN "product_page_reviews";
  ALTER TABLE "_templates_v" DROP COLUMN "version_product_page_reviews";
  DROP TYPE "public"."enum_templates_product_page_reviews";
  DROP TYPE "public"."enum__templates_v_version_product_page_reviews";`)
}
