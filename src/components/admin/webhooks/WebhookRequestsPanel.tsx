import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { 
  FileJson, 
  Copy,
  Check,
  Trash2,
  Info,
  RefreshCw
} from 'lucide-react';
import { useDeleteSample } from '@/hooks/useWebhooks';
import { useQueryClient, useIsFetching } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { WebhookSampleRequest } from '@/types/webhook';

interface WebhookRequestsPanelProps {
  webhookId: string;
  samples: WebhookSampleRequest[];
  selectedSampleId?: string;
  onSelectSample?: (id: string) => void;
  /** payload path -> destinos já mapeados nas ações */
  mappedFields?: Record<string, string[]>;
}

export function WebhookRequestsPanel({
  webhookId,
  samples,
  selectedSampleId: controlledSampleId,
  onSelectSample,
  mappedFields = {},
}: WebhookRequestsPanelProps) {
  const [fieldFilter, setFieldFilter] = useState<'all' | 'unmapped' | 'mapped'>('all');
  const [internalSampleId, setInternalSampleId] = useState<string>(samples[0]?.id || '');
  const selectedSampleId = controlledSampleId ?? internalSampleId;
  const setSelectedSampleId = (id: string) => {
    setInternalSampleId(id);
    onSelectSample?.(id);
  };
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const deleteSample = useDeleteSample();
  const queryClient = useQueryClient();
  const isRefetching = useIsFetching({ queryKey: ['webhook-samples', webhookId] }) > 0;

  const handleRefresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['webhook-samples', webhookId] });
    toast.success('Amostras atualizadas');
  };

  const selectedSample = samples.find(s => s.id === selectedSampleId);
  const fields = selectedSample?.extracted_fields || {};

  const copyField = (fieldPath: string) => {
    navigator.clipboard.writeText(fieldPath);
    setCopiedField(fieldPath);
    toast.success(`Campo "${fieldPath}" copiado!`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDeleteSample = async (sampleId: string) => {
    await deleteSample.mutateAsync(sampleId);
    if (selectedSampleId === sampleId && samples.length > 1) {
      setSelectedSampleId(samples.find(s => s.id !== sampleId)?.id || '');
    }
  };

  const renderFieldValue = (value: any): string => {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };

  const flattenObject = (obj: any, prefix = ''): Record<string, any> => {
    const result: Record<string, any> = {};
    
    for (const key in obj) {
      const fullPath = prefix ? `${prefix}.${key}` : key;
      const value = obj[key];
      
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        Object.assign(result, flattenObject(value, fullPath));
      } else {
        result[fullPath] = value;
      }
    }
    
    return result;
  };

  const flatFields = flattenObject(fields);
  const allEntries = Object.entries(flatFields);
  const totalFields = allEntries.length;
  const mappedCount = allEntries.filter(([path]) => (mappedFields[path] || []).length > 0).length;
  const visibleFields = allEntries.filter(([path]) => {
    const isMapped = (mappedFields[path] || []).length > 0;
    if (fieldFilter === 'mapped') return isMapped;
    if (fieldFilter === 'unmapped') return !isMapped;
    return true;
  });

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg">Requisições de Exemplo</CardTitle>
          <div className="flex items-center gap-2">
            {samples.length > 0 && (
              <Badge variant="secondary">
                {samples.length} {samples.length === 1 ? 'amostra' : 'amostras'}
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefetching}
              className="gap-1.5 h-8"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Campos disponíveis para mapeamento nas ações
        </p>
      </CardHeader>
      <CardContent>
        {samples.length === 0 ? (
          <div className="text-center py-8 border-2 border-dashed rounded-lg">
            <FileJson className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground mb-2">
              Nenhuma requisição recebida ainda
            </p>
            <p className="text-xs text-muted-foreground">
              Envie uma requisição de teste para o webhook e os campos aparecerão aqui
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Sample Selector */}
            <div className="flex items-center gap-2">
              <Select value={selectedSampleId} onValueChange={setSelectedSampleId}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Selecionar amostra" />
                </SelectTrigger>
                <SelectContent>
                  {samples.map((sample) => (
                    <SelectItem key={sample.id} value={sample.id}>
                      {sample.name || 'Requisição'} - {new Date(sample.created_at).toLocaleString('pt-BR')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedSample && (
                <Button 
                  variant="ghost" 
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  onClick={() => handleDeleteSample(selectedSample.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Progresso de mapeamento */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{mappedCount}</span> de{' '}
                <span className="font-medium text-foreground">{totalFields}</span> campos mapeados
                {totalFields > 0 && mappedCount < totalFields && (
                  <span className="ml-1 text-amber-500">
                    · {totalFields - mappedCount} pendente{totalFields - mappedCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {([
                  ['all', 'Todos'],
                  ['unmapped', 'Não mapeados'],
                  ['mapped', 'Mapeados'],
                ] as const).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={fieldFilter === key ? 'secondary' : 'ghost'}
                    className="h-7 px-2 text-xs"
                    onClick={() => setFieldFilter(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Fields List */}
            <div className="rounded-lg border bg-muted/30">
              <div className="p-3 border-b bg-muted/50 flex items-center gap-2">
                <Info className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">
                  Clique em um campo para copiar o caminho
                </span>
              </div>
              <ScrollArea className="h-[400px]">
                <div className="p-2 space-y-1">
                  {visibleFields.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      {fieldFilter === 'unmapped'
                        ? 'Todos os campos desta requisição já foram mapeados'
                        : 'Nenhum campo nesta visualização'}
                    </p>
                  )}
                  {visibleFields.map(([path, value]) => {
                    const targets = mappedFields[path] || [];
                    const isMapped = targets.length > 0;
                    return (
                      <button
                        key={path}
                        onClick={() => copyField(path)}
                        className={`w-full flex items-center justify-between p-2 rounded text-left transition-colors group border ${
                          isMapped
                            ? 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10'
                            : 'border-transparent hover:bg-muted'
                        }`}
                      >
                        <div className="flex-1 min-w-0 mr-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <code className="text-xs font-mono text-primary">{path}</code>
                            {isMapped ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 gap-1 border-emerald-500/40 text-emerald-500"
                              >
                                <Check className="h-3 w-3" />
                                {targets.join(', ')}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] h-5 text-muted-foreground">
                                não mapeado
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {renderFieldValue(value)}
                          </p>
                        </div>
                        {copiedField === path ? (
                          <Check className="h-4 w-4 text-green-500 flex-shrink-0" />
                        ) : (
                          <Copy className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 flex-shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>

            {/* Raw JSON Toggle */}
            <details className="group">
              <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                Ver JSON completo
              </summary>
              <pre className="mt-2 p-3 rounded-lg bg-muted text-xs overflow-auto max-h-48">
                {JSON.stringify(selectedSample?.request_body, null, 2)}
              </pre>
            </details>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
