// Tables included in the admin full backup (public schema, data only).
export const BACKUP_TABLES = [
  "account_deletion_requests","account_verification_links","app_settings","banners","categories",
  "chatbot_audit_log","chatbot_config","chatbot_knowledge","commission_allocation_snapshots",
  "commission_payout_requests","communities","community_access_requests","community_commission_allocations",
  "community_invites","community_members","customer_addresses","customer_auth_audit_logs",
  "customer_search_history","customer_wallet_transactions","customer_wallets","delivery_charge_rules",
  "delivery_staff_wallet_transactions","delivery_staff_wallets","delivery_staff_ward_assignments",
  "flash_sale_products","flash_sales","godown_local_bodies","godown_stock","godown_wards","godowns",
  "locations_districts","locations_local_bodies","notification_reads","notifications","offer_flash_screens",
  "orders","penny_prime_collabs","penny_prime_coupon_uses","penny_prime_coupons","permissions",
  "product_combo_items","product_combos","product_variants","products","profiles","purchase_counter",
  "push_campaigns","role_permissions","roles","scratch_card_claims","scratch_cards",
  "seller_godown_assignments","seller_product_micro_godowns","seller_products","seller_wallet_transactions",
  "seller_wallets","services","stock_transfers","ui_themes","user_roles","utility_seller_areas",
  "utility_service_categories","utility_service_requests","utility_service_variants","utility_services",
] as const;

export function backupFileName(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `pennyekart_backup_${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}.json`;
}
