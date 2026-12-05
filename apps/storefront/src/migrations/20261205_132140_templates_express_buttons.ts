import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "templates" ADD COLUMN "product_page_express" boolean DEFAULT true;
  ALTER TABLE "templates" ADD COLUMN "cart_express" boolean DEFAULT true;
  ALTER TABLE "_templates_v" ADD COLUMN "version_product_page_express" boolean DEFAULT true;
  ALTER TABLE "_templates_v" ADD COLUMN "version_cart_express" boolean DEFAULT true;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "templates" DROP COLUMN "product_page_express";
  ALTER TABLE "templates" DROP COLUMN "cart_express";
  ALTER TABLE "_templates_v" DROP COLUMN "version_product_page_express";
  ALTER TABLE "_templates_v" DROP COLUMN "version_cart_express";`)
}
