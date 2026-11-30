ALTER FUNCTION public.match_deletion_request_mobiles(text[]) SECURITY INVOKER;
ALTER FUNCTION public.delete_unmatched_deletion_requests(uuid[]) SECURITY INVOKER;
GRANT DELETE ON public.account_deletion_requests TO authenticated;
DROP POLICY IF EXISTS "Admins delete unmatched deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Admins delete unmatched deletion requests" ON public.account_deletion_requests
FOR DELETE TO authenticated
USING (
  (public.is_super_admin() OR public.has_permission('read_users'))
  AND NOT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE length(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g')) >= 10
      AND right(regexp_replace(coalesce(p.mobile_number, ''), '[^0-9]', '', 'g'), 10)
        = right(regexp_replace(coalesce(public.account_deletion_requests.mobile, ''), '[^0-9]', '', 'g'), 10)
  )
);