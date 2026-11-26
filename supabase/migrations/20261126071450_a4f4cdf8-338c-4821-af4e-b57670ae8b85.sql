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
     AND NOT public.has_permission('create_purchase')
     AND NOT public.has_permission('read_purchase') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.purchase_counter
  SET last_number = last_number + 1, updated_at = now()
  RETURNING last_number INTO next_num;
  RETURN next_num;
END;
$function$;