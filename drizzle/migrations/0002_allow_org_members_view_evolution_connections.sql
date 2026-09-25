DROP POLICY IF EXISTS "Admins and managers can view evolution instances" ON public.evolution_instances;

CREATE POLICY "Organization members can view evolution instances"
ON public.evolution_instances
FOR SELECT
TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.user_belongs_to_organization(auth.uid(), organization_id)
);