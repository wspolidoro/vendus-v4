DROP POLICY IF EXISTS "Users can update leads in their org" ON public.leads;

CREATE POLICY "Users can update leads in their org"
ON public.leads
FOR UPDATE
TO authenticated
USING (
  (organization_id = (SELECT public.get_user_organization((SELECT auth.uid()))))
  AND (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role))
    OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::app_role))
    OR (assigned_to = (SELECT auth.uid()))
    OR (assigned_to IS NULL)
    OR (sdr_id = (SELECT auth.uid()))
    OR (closer_id = (SELECT auth.uid()))
    OR (
      squad_id IS NOT NULL
      AND squad_id IN (SELECT sm.squad_id FROM public.squad_members sm WHERE sm.user_id = (SELECT auth.uid()))
    )
  )
);

DROP POLICY IF EXISTS "Users can insert lead history" ON public.lead_stage_history;

CREATE POLICY "Users can insert lead history"
ON public.lead_stage_history
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.leads l
    WHERE l.id = lead_stage_history.lead_id
      AND l.organization_id = public.get_user_organization(auth.uid())
      AND (
        l.assigned_to = auth.uid()
        OR l.assigned_to IS NULL
        OR l.sdr_id = auth.uid()
        OR l.closer_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin'::app_role)
        OR public.has_role(auth.uid(), 'manager'::app_role)
        OR (l.squad_id IS NOT NULL AND l.squad_id IN (
          SELECT squad_members.squad_id FROM public.squad_members WHERE squad_members.user_id = auth.uid()
        ))
      )
  )
);