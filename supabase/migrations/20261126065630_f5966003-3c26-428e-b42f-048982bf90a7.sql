REVOKE ALL ON FUNCTION public.credit_delivery_staff_wallet_on_order_delivery() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.force_customer_utility_request_pending() FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.lookup_penny_prime_coupon(text);