CREATE OR REPLACE FUNCTION public.admin_delete_order(_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT COALESCE(public.is_super_admin(), false) THEN
    RAISE EXCEPTION 'Super admin access required';
  END IF;

  PERFORM 1
  FROM public.orders
  WHERE id = _order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.customer_wallet_transactions
  SET order_id = NULL
  WHERE order_id = _order_id;

  UPDATE public.seller_wallet_transactions
  SET order_id = NULL
  WHERE order_id = _order_id;

  UPDATE public.delivery_staff_wallet_transactions
  SET order_id = NULL
  WHERE order_id = _order_id;

  DELETE FROM public.orders
  WHERE id = _order_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_delete_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_order(uuid) TO authenticated;

DROP POLICY IF EXISTS "Authorized can delete orders" ON public.orders;
CREATE POLICY "Super admins can delete orders"
ON public.orders
FOR DELETE
TO authenticated
USING (public.is_super_admin());