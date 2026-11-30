DROP FUNCTION IF EXISTS public.admin_delete_order(uuid);

ALTER TABLE public.customer_wallet_transactions
  DROP CONSTRAINT customer_wallet_transactions_order_id_fkey,
  ADD CONSTRAINT customer_wallet_transactions_order_id_fkey
    FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

ALTER TABLE public.seller_wallet_transactions
  DROP CONSTRAINT seller_wallet_transactions_order_id_fkey,
  ADD CONSTRAINT seller_wallet_transactions_order_id_fkey
    FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

ALTER TABLE public.delivery_staff_wallet_transactions
  DROP CONSTRAINT delivery_staff_wallet_transactions_order_id_fkey,
  ADD CONSTRAINT delivery_staff_wallet_transactions_order_id_fkey
    FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS "Authorized can delete orders" ON public.orders;
DROP POLICY IF EXISTS "Super admins can delete orders" ON public.orders;
CREATE POLICY "Super admins can delete orders"
ON public.orders
FOR DELETE
TO authenticated
USING (public.is_super_admin());