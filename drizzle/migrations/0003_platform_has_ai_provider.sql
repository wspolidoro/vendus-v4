CREATE OR REPLACE FUNCTION public.platform_has_ai_provider(_provider text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_ai_keys k
    WHERE k.provider = _provider AND k.is_active = true
  );
$$;

GRANT EXECUTE ON FUNCTION public.platform_has_ai_provider(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_has_ai_provider(text) TO service_role;