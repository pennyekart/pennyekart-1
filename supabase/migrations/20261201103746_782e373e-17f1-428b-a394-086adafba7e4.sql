CREATE OR REPLACE FUNCTION public.restore_stock_on_order_cancel_or_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _item jsonb;
  _product_id uuid;
  _qty integer;
  _godown_id uuid;
  _target_stock_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Restore only when an authorized manager cancels a delivered order.
    IF OLD.status IS DISTINCT FROM 'delivered'
       OR NEW.status NOT IN ('cancelled', 'canceled') THEN
      RETURN NEW;
    END IF;
    IF auth.uid() IS NOT NULL
       AND NOT public.is_super_admin()
       AND NOT public.has_permission('update_orders') THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    -- A confirmed return has already restored its stock through the return trigger.
    IF OLD.status IS DISTINCT FROM 'delivered' THEN
      RETURN OLD;
    END IF;
  ELSE
    RETURN NULL;
  END IF;

  _godown_id := OLD.godown_id;

  IF jsonb_typeof(OLD.items) = 'array' THEN
    FOR _item IN SELECT value FROM jsonb_array_elements(OLD.items)
    LOOP
      IF COALESCE(_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        CONTINUE;
      END IF;

      _product_id := (_item->>'id')::uuid;
      IF NULLIF(_item->>'quantity', '') IS NULL THEN
        _qty := 1;
      ELSIF (_item->>'quantity') ~ '^[0-9]+$' THEN
        _qty := (_item->>'quantity')::integer;
      ELSE
        CONTINUE;
      END IF;

      IF _qty <= 0 THEN
        CONTINUE;
      END IF;

      IF EXISTS (SELECT 1 FROM public.seller_products WHERE id = _product_id) THEN
        UPDATE public.seller_products
        SET stock = stock + _qty
        WHERE id = _product_id;
      ELSIF _godown_id IS NOT NULL THEN
        SELECT id INTO _target_stock_id
        FROM public.godown_stock
        WHERE godown_id = _godown_id AND product_id = _product_id
        ORDER BY created_at DESC
        LIMIT 1;

        IF _target_stock_id IS NOT NULL THEN
          UPDATE public.godown_stock
          SET quantity = quantity + _qty, updated_at = now()
          WHERE id = _target_stock_id;
        ELSE
          INSERT INTO public.godown_stock (godown_id, product_id, quantity, purchase_price)
          VALUES (_godown_id, _product_id, _qty, 0);
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.restore_stock_on_order_cancel_or_delete() FROM PUBLIC, anon, authenticated;