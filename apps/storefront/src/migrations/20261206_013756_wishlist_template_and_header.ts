import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_templates_wishlist_variant" AS ENUM('grid', 'list');
  CREATE TYPE "public"."enum__templates_v_version_wishlist_variant" AS ENUM('grid', 'list');
  ALTER TABLE "header" ADD COLUMN "utilities_wishlist" boolean DEFAULT true;
  ALTER TABLE "_header_v" ADD COLUMN "version_utilities_wishlist" boolean DEFAULT true;
  ALTER TABLE "templates" ADD COLUMN "wishlist_variant" "enum_templates_wishlist_variant" DEFAULT 'grid';
  ALTER TABLE "_templates_v" ADD COLUMN "version_wishlist_variant" "enum__templates_v_version_wishlist_variant" DEFAULT 'grid';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "header" DROP COLUMN "utilities_wishlist";
  ALTER TABLE "_header_v" DROP COLUMN "version_utilities_wishlist";
  ALTER TABLE "templates" DROP COLUMN "wishlist_variant";
  ALTER TABLE "_templates_v" DROP COLUMN "version_wishlist_variant";
  DROP TYPE "public"."enum_templates_wishlist_variant";
  DROP TYPE "public"."enum__templates_v_version_wishlist_variant";`)
}
