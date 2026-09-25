import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// O cancelamento de inscrição agora é tratado pelo link do próprio e-mail
// (gerenciado pelo Lovable Emails). Esta página permanece para links antigos.
export default function Unsubscribe() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="max-w-md w-full">
        <CardHeader><CardTitle>Cancelar inscrição</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground">
            Para cancelar o recebimento de e-mails, use o link "Cancelar inscrição" presente no rodapé do e-mail mais recente que você recebeu.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
