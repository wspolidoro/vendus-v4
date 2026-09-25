import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { LeadDetailPage } from '@/components/lead/LeadDetailPage';

/**
 * Abre o registro do lead quando a URL traz ?lead=<id>.
 * Usado pelos avisos do sininho e das notificações no celular.
 */
export function LeadDeepLinkDialog({ isAdminView = false }: { isAdminView?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const leadId = searchParams.get('lead');

  const close = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('lead');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  if (!leadId) return null;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-w-5xl h-[85vh] overflow-hidden p-0">
        <DialogTitle className="sr-only">Detalhes do lead</DialogTitle>
        <div className="h-full overflow-hidden">
          <LeadDetailPage leadId={leadId} onBack={close} isAdminView={isAdminView} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
