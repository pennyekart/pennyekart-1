-- Keep public app settings limited to values used by public customer screens.
DROP POLICY IF EXISTS "Anyone can read app settings" ON public.app_settings;
CREATE POLICY "Public can read safe app settings"
ON public.app_settings FOR SELECT TO anon, authenticated
USING (key IN (
  'android_app_url', 'ios_app_url', 'pennycarbs_url', 'google_maps_api_key', 'ui_display_settings',
  'wallet_rule_max_redeem_enabled', 'wallet_rule_max_redeem_amount',
  'wallet_rule_first_purchase_enabled', 'wallet_rule_first_purchase_amount',
  'wallet_rule_midnight_enabled', 'wallet_rule_midnight_amount',
  'wallet_rule_signup_enabled', 'wallet_rule_signup_amount'
));
CREATE POLICY "Authorized admins can read protected app settings"
ON public.app_settings FOR SELECT TO authenticated
USING (
  key <> 'pennycarbs_api_key'
  AND (
    public.is_super_admin()
    OR public.has_permission('read_settings')
    OR public.has_permission('read_products')
    OR public.has_permission('read_wallets')
    OR public.has_permission('manage_wallet_rules')
    OR public.has_permission('read_communities')
  )
);

CREATE OR REPLACE FUNCTION public.guard_commission_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  protected_keys text[] := ARRAY[
    'community_creator_commission_percent',
    'community_creator_commission_rules',
    'wallet_rule_signup_amount',
    'wallet_rule_signup_enabled'
  ];
BEGIN
  IF NEW.key = ANY(protected_keys) AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only the super admin can change protected settings'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.key = ANY(protected_keys) AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only the super admin can change protected settings'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$function$;

-- Chat configuration is read by trusted edge functions and authorized admins only.
DROP POLICY IF EXISTS "Anyone can read chatbot config" ON public.chatbot_config;
-- Audit events are written by the trusted chat edge function, not browser clients.
DROP POLICY IF EXISTS "System can insert audit log" ON public.chatbot_audit_log;

-- Warehouse maps are visible only to authorized staff, the customer's own area, or assigned delivery wards.
DROP POLICY IF EXISTS "Anyone can read godown local bodies" ON public.godown_local_bodies;
CREATE POLICY "Authorized users can read godown local bodies"
ON public.godown_local_bodies FOR SELECT TO authenticated
USING (
  public.is_super_admin()
  OR public.has_permission('read_godowns')
  OR public.has_permission('read_stock')
  OR public.has_permission('read_products')
  OR public.has_permission('read_offers')
  OR public.has_permission('read_reports')
  OR public.has_permission('read_purchase')
  OR public.has_permission('read_selling_partners')
  OR public.has_permission('read_delivery')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.local_body_id = godown_local_bodies.local_body_id
  )
  OR EXISTS (
    SELECT 1 FROM public.delivery_staff_ward_assignments a
    WHERE a.staff_user_id = auth.uid() AND a.local_body_id = godown_local_bodies.local_body_id
  )
);

DROP POLICY IF EXISTS "Anyone can read godown wards" ON public.godown_wards;
CREATE POLICY "Authorized users can read assigned godown wards"
ON public.godown_wards FOR SELECT TO authenticated
USING (
  public.is_super_admin()
  OR public.has_permission('read_godowns')
  OR public.has_permission('read_stock')
  OR public.has_permission('read_products')
  OR public.has_permission('read_offers')
  OR public.has_permission('read_reports')
  OR public.has_permission('read_purchase')
  OR public.has_permission('read_selling_partners')
  OR public.has_permission('read_delivery')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.local_body_id = godown_wards.local_body_id
      AND p.ward_number = godown_wards.ward_number
  )
  OR EXISTS (
    SELECT 1 FROM public.delivery_staff_ward_assignments a
    WHERE a.staff_user_id = auth.uid()
      AND a.local_body_id = godown_wards.local_body_id
      AND a.ward_number = godown_wards.ward_number
  )
);

DROP POLICY IF EXISTS "Anyone can read stock" ON public.godown_stock;
CREATE POLICY "Authorized users can read area stock"
ON public.godown_stock FOR SELECT TO authenticated
USING (
  public.is_super_admin()
  OR public.has_permission('read_godowns')
  OR public.has_permission('read_stock')
  OR public.has_permission('read_products')
  OR public.has_permission('read_offers')
  OR public.has_permission('read_reports')
  OR public.has_permission('read_purchase')
  OR public.has_permission('read_selling_partners')
  OR public.has_permission('read_delivery')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND (
        EXISTS (
          SELECT 1 FROM public.godown_wards gw
          WHERE gw.godown_id = godown_stock.godown_id
            AND gw.local_body_id = p.local_body_id
            AND gw.ward_number = p.ward_number
        )
        OR EXISTS (
          SELECT 1 FROM public.godown_local_bodies glb
          WHERE glb.godown_id = godown_stock.godown_id
            AND glb.local_body_id = p.local_body_id
        )
      )
  )
  OR EXISTS (
    SELECT 1
    FROM public.delivery_staff_ward_assignments a
    JOIN public.godown_wards gw
      ON gw.local_body_id = a.local_body_id AND gw.ward_number = a.ward_number
    WHERE a.staff_user_id = auth.uid() AND gw.godown_id = godown_stock.godown_id
  )
);

DROP POLICY IF EXISTS "Anyone can read seller product micro godowns" ON public.seller_product_micro_godowns;
CREATE POLICY "Customers and product staff can read relevant micro godowns"
ON public.seller_product_micro_godowns FOR SELECT TO authenticated
USING (
  public.is_super_admin()
  OR public.has_permission('read_products')
  OR public.has_permission('update_products')
  OR EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.godown_wards gw
      ON gw.local_body_id = p.local_body_id AND gw.ward_number = p.ward_number
    WHERE p.user_id = auth.uid() AND gw.godown_id = seller_product_micro_godowns.godown_id
  )
);

DROP POLICY IF EXISTS "Anyone can view utility seller areas" ON public.utility_seller_areas;
CREATE POLICY "Sellers customers and service staff can read utility areas"
ON public.utility_seller_areas FOR SELECT TO authenticated
USING (
  seller_user_id = auth.uid()
  OR public.is_super_admin()
  OR public.has_permission('read_services')
  OR public.has_permission('read_utility_services')
  OR public.has_permission('read_selling_partners')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.local_body_id = utility_seller_areas.local_body_id
      AND (utility_seller_areas.ward_number IS NULL OR p.ward_number = utility_seller_areas.ward_number)
  )
);

-- Penny Prime collaborators can see their own records; coupon checks expose only the minimal active coupon details.
DROP POLICY IF EXISTS "Authenticated can read collabs for validation" ON public.penny_prime_collabs;
DROP POLICY IF EXISTS "Anyone authenticated can create collab" ON public.penny_prime_collabs;
CREATE POLICY "Owners and Penny Prime admins can read collabs"
ON public.penny_prime_collabs FOR SELECT TO authenticated
USING (
  agent_user_id = auth.uid()
  OR public.is_super_admin()
  OR public.has_permission('read_penny_prime')
  OR public.has_permission('read_orders')
);
CREATE POLICY "Users can create their own pending collabs"
ON public.penny_prime_collabs FOR INSERT TO authenticated
WITH CHECK (
  agent_user_id = auth.uid()
  AND margin_status = 'pending'
  AND margin_paid_at IS NULL
  AND margin_paid_by IS NULL
  AND EXISTS (
    SELECT 1 FROM public.penny_prime_coupons c
    WHERE c.id = penny_prime_collabs.coupon_id AND c.is_active = true
  )
);

CREATE OR REPLACE FUNCTION public.lookup_penny_prime_coupon(_code text)
RETURNS TABLE (
  collab_id uuid,
  coupon_id uuid,
  customer_discount_type text,
  customer_discount_value numeric,
  product_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT c.id, p.id, p.customer_discount_type, p.customer_discount_value, p.product_id
  FROM public.penny_prime_collabs c
  JOIN public.penny_prime_coupons p ON p.id = c.coupon_id
  WHERE auth.uid() IS NOT NULL
    AND length(btrim(_code)) BETWEEN 1 AND 64
    AND c.collab_code = btrim(_code)
    AND p.is_active = true
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.lookup_penny_prime_coupon(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_penny_prime_coupon(text) TO authenticated;

DROP POLICY IF EXISTS "System can insert coupon uses" ON public.penny_prime_coupon_uses;
CREATE POLICY "Customers can record coupon use for their own order"
ON public.penny_prime_coupon_uses FOR INSERT TO authenticated
WITH CHECK (
  customer_user_id = auth.uid()
  AND agent_margin_amount = 0
  AND order_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = penny_prime_coupon_uses.order_id AND o.user_id = auth.uid()
  )
);

-- Purchase numbers are readable by purchase staff; only purchase staff can advance the counter function.
DROP POLICY IF EXISTS "Authenticated users can read purchase_counter" ON public.purchase_counter;
DROP POLICY IF EXISTS "Authenticated users can update purchase_counter" ON public.purchase_counter;
CREATE POLICY "Purchase staff can read purchase counter"
ON public.purchase_counter FOR SELECT TO authenticated
USING (
  public.is_super_admin()
  OR public.has_permission('read_purchase')
  OR public.has_permission('create_purchase')
);
CREATE OR REPLACE FUNCTION public.get_next_purchase_number()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  next_num integer;
BEGIN
  IF auth.uid() IS NOT NULL
     AND NOT public.is_super_admin()
     AND NOT public.has_permission('create_purchase') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.purchase_counter
  SET last_number = last_number + 1, updated_at = now()
  RETURNING last_number INTO next_num;
  RETURN next_num;
END;
$function$;

-- Customer-created service requests cannot start in an accepted or completed state.
CREATE OR REPLACE FUNCTION public.force_customer_utility_request_pending()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.customer_user_id = auth.uid()
     AND NOT public.is_super_admin()
     AND NOT public.has_permission('update_services') THEN
    NEW.status := 'pending';
    NEW.admin_notes := NULL;
    NEW.quoted_amount := NULL;
    NEW.accepted_by := NULL;
    NEW.availability_unit := NULL;
    NEW.availability_value := NULL;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS a_force_customer_request_pending ON public.utility_service_requests;
CREATE TRIGGER a_force_customer_request_pending
BEFORE INSERT ON public.utility_service_requests
FOR EACH ROW EXECUTE FUNCTION public.force_customer_utility_request_pending();

-- Delivery wallet balances and ledger entries are written only by this trusted order transition.
DROP POLICY IF EXISTS "Staff can update own wallet" ON public.delivery_staff_wallets;
DROP POLICY IF EXISTS "Staff can insert own wallet" ON public.delivery_staff_wallets;
CREATE POLICY "Staff can create their own empty wallet"
ON public.delivery_staff_wallets FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = staff_user_id
  AND COALESCE(balance, 0) = 0
  AND COALESCE(earning_balance, 0) = 0
);
DROP POLICY IF EXISTS "Staff can insert own transactions" ON public.delivery_staff_wallet_transactions;

CREATE OR REPLACE FUNCTION public.credit_delivery_staff_wallet_on_order_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  wallet_id uuid;
  delivery_type text;
  collection_amount numeric;
  earning_amount numeric := 30;
BEGIN
  IF NEW.status IS DISTINCT FROM 'delivered'
     OR OLD.status = 'delivered'
     OR NEW.assigned_delivery_staff_id IS NULL
     OR COALESCE(NEW.is_self_delivery, false) THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = NEW.assigned_delivery_staff_id
      AND p.user_type = 'delivery_staff'
      AND p.is_approved = true
      AND COALESCE(p.is_blocked, false) = false
  ) THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> NEW.assigned_delivery_staff_id
     AND NOT public.is_super_admin()
     AND NOT public.has_permission('update_orders') THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.delivery_staff_wallets (staff_user_id, balance, earning_balance)
  VALUES (NEW.assigned_delivery_staff_id, 0, 0)
  ON CONFLICT (staff_user_id) DO NOTHING;

  SELECT w.id INTO wallet_id
  FROM public.delivery_staff_wallets w
  WHERE w.staff_user_id = NEW.assigned_delivery_staff_id
  FOR UPDATE;

  IF wallet_id IS NULL THEN
    RETURN NEW;
  END IF;

  collection_amount := GREATEST(COALESCE(NEW.total, 0), 0);
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_staff_wallet_transactions t
    WHERE t.order_id = NEW.id
      AND t.staff_user_id = NEW.assigned_delivery_staff_id
      AND t.type = 'credit'
  ) THEN
    UPDATE public.delivery_staff_wallets
    SET balance = COALESCE(balance, 0) + collection_amount,
        updated_at = now()
    WHERE id = wallet_id;
    INSERT INTO public.delivery_staff_wallet_transactions (
      wallet_id, staff_user_id, order_id, amount, type, description
    ) VALUES (
      wallet_id, NEW.assigned_delivery_staff_id, NEW.id, collection_amount, 'credit',
      'Collection for order ' || left(NEW.id::text, 8) || ' — ₹' || collection_amount
    );
  END IF;

  SELECT p.delivery_type INTO delivery_type
  FROM public.profiles p WHERE p.user_id = NEW.assigned_delivery_staff_id;

  IF delivery_type = 'part_time' AND NOT EXISTS (
    SELECT 1 FROM public.delivery_staff_wallet_transactions t
    WHERE t.order_id = NEW.id
      AND t.staff_user_id = NEW.assigned_delivery_staff_id
      AND t.type = 'earning_credit'
  ) THEN
    UPDATE public.delivery_staff_wallets
    SET earning_balance = COALESCE(earning_balance, 0) + earning_amount,
        updated_at = now()
    WHERE id = wallet_id;
    INSERT INTO public.delivery_staff_wallet_transactions (
      wallet_id, staff_user_id, order_id, amount, type, description
    ) VALUES (
      wallet_id, NEW.assigned_delivery_staff_id, NEW.id, earning_amount, 'earning_credit',
      'Delivery earning for order ' || left(NEW.id::text, 8)
    );
  END IF;

  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_credit_delivery_staff_wallet_on_delivery ON public.orders;
CREATE TRIGGER trg_credit_delivery_staff_wallet_on_delivery
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'delivered')
EXECUTE FUNCTION public.credit_delivery_staff_wallet_on_order_delivery();

-- Bind storage writes to image owners or the matching admin capabilities.
DROP POLICY IF EXISTS "Authenticated users can upload product images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update product images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete product images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload banner images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update banner images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete banner images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload category images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update category images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete category images" ON storage.objects;

CREATE POLICY "Users can upload their own product images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'products' AND owner_id = (SELECT auth.uid()::text));
CREATE POLICY "Owners and product admins can update product images"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'products'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR public.is_super_admin()
    OR public.has_permission('update_products')
    OR public.has_permission('delete_products')
  )
)
WITH CHECK (
  bucket_id = 'products'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR public.is_super_admin()
    OR public.has_permission('update_products')
    OR public.has_permission('delete_products')
  )
);
CREATE POLICY "Owners and product admins can delete product images"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'products'
  AND (
    owner_id = (SELECT auth.uid()::text)
    OR public.is_super_admin()
    OR public.has_permission('update_products')
    OR public.has_permission('delete_products')
  )
);

CREATE POLICY "Authorized staff can upload banner images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'banners'
  AND owner_id = (SELECT auth.uid()::text)
  AND (
    public.is_super_admin()
    OR public.has_permission('create_banners') OR public.has_permission('update_banners')
    OR public.has_permission('create_notifications') OR public.has_permission('update_notifications')
    OR public.has_permission('create_scratch_rewards') OR public.has_permission('update_scratch_rewards')
    OR public.has_permission('update_products') OR public.has_permission('update_themes')
    OR public.has_permission('update_settings') OR public.has_permission('create_offers')
    OR public.has_permission('update_offers')
  )
);
CREATE POLICY "Authorized staff can update banner images"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'banners'
  AND (
    public.is_super_admin()
    OR public.has_permission('create_banners') OR public.has_permission('update_banners')
    OR public.has_permission('create_notifications') OR public.has_permission('update_notifications')
    OR public.has_permission('create_scratch_rewards') OR public.has_permission('update_scratch_rewards')
    OR public.has_permission('update_products') OR public.has_permission('update_themes')
    OR public.has_permission('update_settings') OR public.has_permission('create_offers')
    OR public.has_permission('update_offers')
  )
)
WITH CHECK (
  bucket_id = 'banners'
  AND (
    public.is_super_admin()
    OR public.has_permission('create_banners') OR public.has_permission('update_banners')
    OR public.has_permission('create_notifications') OR public.has_permission('update_notifications')
    OR public.has_permission('create_scratch_rewards') OR public.has_permission('update_scratch_rewards')
    OR public.has_permission('update_products') OR public.has_permission('update_themes')
    OR public.has_permission('update_settings') OR public.has_permission('create_offers')
    OR public.has_permission('update_offers')
  )
);
CREATE POLICY "Authorized staff can delete banner images"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'banners'
  AND (
    public.is_super_admin()
    OR public.has_permission('delete_banners') OR public.has_permission('update_banners')
    OR public.has_permission('delete_notifications') OR public.has_permission('update_notifications')
    OR public.has_permission('delete_scratch_rewards') OR public.has_permission('update_scratch_rewards')
    OR public.has_permission('update_products') OR public.has_permission('update_themes')
    OR public.has_permission('update_settings') OR public.has_permission('delete_offers')
    OR public.has_permission('update_offers')
  )
);

CREATE POLICY "Authorized staff can upload category images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'categories'
  AND owner_id = (SELECT auth.uid()::text)
  AND (
    public.is_super_admin()
    OR public.has_permission('create_categories') OR public.has_permission('update_categories')
    OR public.has_permission('create_services') OR public.has_permission('update_services')
    OR public.has_permission('create_scratch_rewards') OR public.has_permission('update_scratch_rewards')
  )
);
CREATE POLICY "Authorized staff can update category images"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'categories'
  AND (
    public.is_super_admin()
    OR public.has_permission('update_categories') OR public.has_permission('delete_categories')
    OR public.has_permission('update_services') OR public.has_permission('delete_services')
    OR public.has_permission('update_scratch_rewards') OR public.has_permission('delete_scratch_rewards')
  )
)
WITH CHECK (
  bucket_id = 'categories'
  AND (
    public.is_super_admin()
    OR public.has_permission('update_categories') OR public.has_permission('delete_categories')
    OR public.has_permission('update_services') OR public.has_permission('delete_services')
    OR public.has_permission('update_scratch_rewards') OR public.has_permission('delete_scratch_rewards')
  )
);
CREATE POLICY "Authorized staff can delete category images"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'categories'
  AND (
    public.is_super_admin()
    OR public.has_permission('delete_categories') OR public.has_permission('update_categories')
    OR public.has_permission('delete_services') OR public.has_permission('update_services')
    OR public.has_permission('delete_scratch_rewards') OR public.has_permission('update_scratch_rewards')
  )
);