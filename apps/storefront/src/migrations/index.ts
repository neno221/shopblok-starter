import * as migration_20261009_115513_initial from './20261009_115513_initial';
import * as migration_20261026_174226_market_time_zones from './20261026_174226_market_time_zones';
import * as migration_20261028_154553_localized_parent_id_indexes from './20261028_154553_localized_parent_id_indexes';
import * as migration_20261028_164715_cms_foundations from './20261028_164715_cms_foundations';
import * as migration_20261028_194034_sync from './20261028_194034_sync';
import * as migration_20261028_211336_email_templates from './20261028_211336_email_templates';
import * as migration_20261028_220728_ui_strings from './20261028_220728_ui_strings';
import * as migration_20261029_000652_globals from './20261029_000652_globals';
import * as migration_20261029_020305_blocks from './20261029_020305_blocks';
import * as migration_20261029_032810_forms from './20261029_032810_forms';
import * as migration_20261029_045853_commerce_blocks from './20261029_045853_commerce_blocks';
import * as migration_20261029_074259_pages from './20261029_074259_pages';
import * as migration_20261029_104144_catalog_content from './20261029_104144_catalog_content';
import * as migration_20261029_130958_posts from './20261029_130958_posts';
import * as migration_20261029_142450_seo_redirects from './20261029_142450_seo_redirects';
import * as migration_20261031_021246_drop_markets_global from './20261031_021246_drop_markets_global';
import * as migration_20261106_122518_add_persian from './20261106_122518_add_persian';
import * as migration_20261107_102559_templates_global from './20261107_102559_templates_global';
import * as migration_20261107_113348_listing_variants from './20261107_113348_listing_variants';
import * as migration_20261107_130650_hero_variants from './20261107_130650_hero_variants';
import * as migration_20261107_135645_cart_variants from './20261107_135645_cart_variants';
import * as migration_20261107_152528_content_variants from './20261107_152528_content_variants';
import * as migration_20261107_163728_checkout_receipt_variants from './20261107_163728_checkout_receipt_variants';
import * as migration_20261107_171250_catalog_variants from './20261107_171250_catalog_variants';
import * as migration_20261107_183640_localized_layout from './20261107_183640_localized_layout';
import * as migration_20261107_193458_product_page_variants from './20261107_193458_product_page_variants';
import * as migration_20261107_203523_catalog_sections from './20261107_203523_catalog_sections';
import * as migration_20261111_090000_renew_layout_copy_ids from './20261111_090000_renew_layout_copy_ids';
import * as migration_20261112_135006_email_types_newsletter from './20261112_135006_email_types_newsletter';
import * as migration_20261125_234610_media_storage_fields from './20261125_234610_media_storage_fields';
import * as migration_20261126_101550_payload_394_constraint_names from './20261126_101550_payload_394_constraint_names';
import * as migration_20261126_175901_private_file_storage from './20261126_175901_private_file_storage';
import * as migration_20261126_213030_consent_records from './20261126_213030_consent_records';
import * as migration_20261205_083256_shop_features_and_reviews_policy from './20261205_083256_shop_features_and_reviews_policy';
import * as migration_20261205_132140_templates_express_buttons from './20261205_132140_templates_express_buttons';
import * as migration_20261205_150134_templates_reviews_section from './20261205_150134_templates_reviews_section';
import * as migration_20261205_173350_templates_comparison from './20261205_173350_templates_comparison';
import * as migration_20261205_194533_testimonials_source from './20261205_194533_testimonials_source';
import * as migration_20261206_013756_wishlist_template_and_header from './20261206_013756_wishlist_template_and_header';
import * as migration_20261221_105518_a11y_media_and_video_tracks from './20261221_105518_a11y_media_and_video_tracks';

export const migrations = [
  {
    up: migration_20261009_115513_initial.up,
    down: migration_20261009_115513_initial.down,
    name: '20261009_115513_initial',
  },
  {
    up: migration_20261026_174226_market_time_zones.up,
    down: migration_20261026_174226_market_time_zones.down,
    name: '20261026_174226_market_time_zones',
  },
  {
    up: migration_20261028_154553_localized_parent_id_indexes.up,
    down: migration_20261028_154553_localized_parent_id_indexes.down,
    name: '20261028_154553_localized_parent_id_indexes',
  },
  {
    up: migration_20261028_164715_cms_foundations.up,
    down: migration_20261028_164715_cms_foundations.down,
    name: '20261028_164715_cms_foundations',
  },
  {
    up: migration_20261028_194034_sync.up,
    down: migration_20261028_194034_sync.down,
    name: '20261028_194034_sync',
  },
  {
    up: migration_20261028_211336_email_templates.up,
    down: migration_20261028_211336_email_templates.down,
    name: '20261028_211336_email_templates',
  },
  {
    up: migration_20261028_220728_ui_strings.up,
    down: migration_20261028_220728_ui_strings.down,
    name: '20261028_220728_ui_strings',
  },
  {
    up: migration_20261029_000652_globals.up,
    down: migration_20261029_000652_globals.down,
    name: '20261029_000652_globals',
  },
  {
    up: migration_20261029_020305_blocks.up,
    down: migration_20261029_020305_blocks.down,
    name: '20261029_020305_blocks',
  },
  {
    up: migration_20261029_032810_forms.up,
    down: migration_20261029_032810_forms.down,
    name: '20261029_032810_forms',
  },
  {
    up: migration_20261029_045853_commerce_blocks.up,
    down: migration_20261029_045853_commerce_blocks.down,
    name: '20261029_045853_commerce_blocks',
  },
  {
    up: migration_20261029_074259_pages.up,
    down: migration_20261029_074259_pages.down,
    name: '20261029_074259_pages',
  },
  {
    up: migration_20261029_104144_catalog_content.up,
    down: migration_20261029_104144_catalog_content.down,
    name: '20261029_104144_catalog_content',
  },
  {
    up: migration_20261029_130958_posts.up,
    down: migration_20261029_130958_posts.down,
    name: '20261029_130958_posts',
  },
  {
    up: migration_20261029_142450_seo_redirects.up,
    down: migration_20261029_142450_seo_redirects.down,
    name: '20261029_142450_seo_redirects',
  },
  {
    up: migration_20261031_021246_drop_markets_global.up,
    down: migration_20261031_021246_drop_markets_global.down,
    name: '20261031_021246_drop_markets_global',
  },
  {
    up: migration_20261106_122518_add_persian.up,
    down: migration_20261106_122518_add_persian.down,
    name: '20261106_122518_add_persian',
  },
  {
    up: migration_20261107_102559_templates_global.up,
    down: migration_20261107_102559_templates_global.down,
    name: '20261107_102559_templates_global',
  },
  {
    up: migration_20261107_113348_listing_variants.up,
    down: migration_20261107_113348_listing_variants.down,
    name: '20261107_113348_listing_variants',
  },
  {
    up: migration_20261107_130650_hero_variants.up,
    down: migration_20261107_130650_hero_variants.down,
    name: '20261107_130650_hero_variants',
  },
  {
    up: migration_20261107_135645_cart_variants.up,
    down: migration_20261107_135645_cart_variants.down,
    name: '20261107_135645_cart_variants',
  },
  {
    up: migration_20261107_152528_content_variants.up,
    down: migration_20261107_152528_content_variants.down,
    name: '20261107_152528_content_variants',
  },
  {
    up: migration_20261107_163728_checkout_receipt_variants.up,
    down: migration_20261107_163728_checkout_receipt_variants.down,
    name: '20261107_163728_checkout_receipt_variants',
  },
  {
    up: migration_20261107_171250_catalog_variants.up,
    down: migration_20261107_171250_catalog_variants.down,
    name: '20261107_171250_catalog_variants',
  },
  {
    up: migration_20261107_183640_localized_layout.up,
    down: migration_20261107_183640_localized_layout.down,
    name: '20261107_183640_localized_layout',
  },
  {
    up: migration_20261107_193458_product_page_variants.up,
    down: migration_20261107_193458_product_page_variants.down,
    name: '20261107_193458_product_page_variants',
  },
  {
    up: migration_20261107_203523_catalog_sections.up,
    down: migration_20261107_203523_catalog_sections.down,
    name: '20261107_203523_catalog_sections',
  },
  {
    up: migration_20261111_090000_renew_layout_copy_ids.up,
    down: migration_20261111_090000_renew_layout_copy_ids.down,
    name: '20261111_090000_renew_layout_copy_ids',
  },
  {
    up: migration_20261112_135006_email_types_newsletter.up,
    down: migration_20261112_135006_email_types_newsletter.down,
    name: '20261112_135006_email_types_newsletter',
  },
  {
    up: migration_20261125_234610_media_storage_fields.up,
    down: migration_20261125_234610_media_storage_fields.down,
    name: '20261125_234610_media_storage_fields',
  },
  {
    up: migration_20261126_101550_payload_394_constraint_names.up,
    down: migration_20261126_101550_payload_394_constraint_names.down,
    name: '20261126_101550_payload_394_constraint_names',
  },
  {
    up: migration_20261126_175901_private_file_storage.up,
    down: migration_20261126_175901_private_file_storage.down,
    name: '20261126_175901_private_file_storage',
  },
  {
    up: migration_20261126_213030_consent_records.up,
    down: migration_20261126_213030_consent_records.down,
    name: '20261126_213030_consent_records',
  },
  {
    up: migration_20261205_083256_shop_features_and_reviews_policy.up,
    down: migration_20261205_083256_shop_features_and_reviews_policy.down,
    name: '20261205_083256_shop_features_and_reviews_policy',
  },
  {
    up: migration_20261205_132140_templates_express_buttons.up,
    down: migration_20261205_132140_templates_express_buttons.down,
    name: '20261205_132140_templates_express_buttons',
  },
  {
    up: migration_20261205_150134_templates_reviews_section.up,
    down: migration_20261205_150134_templates_reviews_section.down,
    name: '20261205_150134_templates_reviews_section',
  },
  {
    up: migration_20261205_173350_templates_comparison.up,
    down: migration_20261205_173350_templates_comparison.down,
    name: '20261205_173350_templates_comparison',
  },
  {
    up: migration_20261205_194533_testimonials_source.up,
    down: migration_20261205_194533_testimonials_source.down,
    name: '20261205_194533_testimonials_source',
  },
  {
    up: migration_20261206_013756_wishlist_template_and_header.up,
    down: migration_20261206_013756_wishlist_template_and_header.down,
    name: '20261206_013756_wishlist_template_and_header',
  },
  {
    up: migration_20261221_105518_a11y_media_and_video_tracks.up,
    down: migration_20261221_105518_a11y_media_and_video_tracks.down,
    name: '20261221_105518_a11y_media_and_video_tracks'
  },
];
