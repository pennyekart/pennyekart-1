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

  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.user_id THEN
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