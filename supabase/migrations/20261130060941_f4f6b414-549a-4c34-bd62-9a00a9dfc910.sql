DROP POLICY IF EXISTS "Anyone can submit deletion request" ON public.account_deletion_requests;
REVOKE INSERT ON public.account_deletion_requests FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.account_deletion_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.is_registered_deletion_mobile(_mobile text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE length(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g')) >= 10
      AND right(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g'), 10)
        = right(regexp_replace(coalesce(_mobile, ''), '[^0-9]', '', 'g'), 10)
  );
$$;
REVOKE ALL ON FUNCTION public.is_registered_deletion_mobile(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_registered_deletion_mobile(text) TO service_role;

CREATE OR REPLACE FUNCTION public.match_deletion_request_mobiles(_mobiles text[])
RETURNS TABLE(mobile text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_super_admin() OR public.has_permission('read_users')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT DISTINCT right(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g'), 10)
  FROM public.profiles AS p
  WHERE length(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g')) >= 10
    AND right(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g'), 10) IN (
      SELECT right(regexp_replace(coalesce(input.mobile, ''), '[^0-9]', '', 'g'), 10)
      FROM unnest(coalesce(_mobiles, ARRAY[]::text[])) AS input(mobile)
      WHERE length(regexp_replace(coalesce(input.mobile, ''), '[^0-9]', '', 'g')) >= 10
    );
END;
$$;
REVOKE ALL ON FUNCTION public.match_deletion_request_mobiles(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_deletion_request_mobiles(text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_unmatched_deletion_requests(_request_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_super_admin() OR public.has_permission('read_users')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF coalesce(array_length(_request_ids, 1), 0) > 500 THEN
    RAISE EXCEPTION 'Too many requests';
  END IF;

  DELETE FROM public.account_deletion_requests AS r
  WHERE r.id = ANY(coalesce(_request_ids, ARRAY[]::uuid[]))
    AND NOT EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE length(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g')) >= 10
        AND right(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g'), 10)
          = right(regexp_replace(coalesce(r.mobile, ''), '[^0-9]', '', 'g'), 10)
    );

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_unmatched_deletion_requests(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_unmatched_deletion_requests(uuid[]) TO authenticated, service_role;