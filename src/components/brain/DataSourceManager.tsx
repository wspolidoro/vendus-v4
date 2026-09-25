import { useState } from 'react';
import * as XLSX from 'xlsx';
import { Database, FileSpreadsheet, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useCreateKnowledgeSource, useKnowledgeSourcesByType } from '@/hooks/useKnowledgeSources';
import { KnowledgeSourceCard } from './KnowledgeSourceCard';
import { toast } from 'sonner';

interface DataSourceManagerProps {
  productId: string;
}

const MAX_ROWS = 500;
const MAX_COLUMNS = 50;
const MAX_CELL_CHARS = 500;
const MAX_SERIALIZED_CHARS = 50_000;

function normalizeRows(rows: Record<string, unknown>[]) {
  return rows.slice(0, MAX_ROWS).map((row) => {
    const entries = Object.entries(row).slice(0, MAX_COLUMNS).map(([key, value]) => [
      key.slice(0, 120),
      String(value ?? '').slice(0, MAX_CELL_CHARS),
    ]);
    return Object.fromEntries(entries);
  });
}

export function DataSourceManager({ productId }: DataSourceManagerProps) {
  const { data: sources, isLoading } = useKnowledgeSourcesByType(productId, 'data');
  const createSource = useCreateKnowledgeSource();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [content, setContent] = useState('');
  const [isParsing, setIsParsing] = useState(false);

  const reset = () => {
    setTitle('');
    setCategory('');
    setContent('');
  };

  const saveManual = async () => {
    if (!title.trim() || content.trim().length < 3) {
      toast.error('Informe um título e os dados que serão usados pela IA');
      return;
    }

    try {
      const normalizedContent = content.trim().slice(0, MAX_SERIALIZED_CHARS);
      await createSource.mutateAsync({
        product_id: productId,
        source_type: 'data',
        title: title.trim(),
        description: category.trim() || 'Dados estruturados adicionados manualmente',
        data_category: category.trim() || 'manual',
        data_json: { format: 'manual', content: normalizedContent },
        raw_content: normalizedContent,
        extracted_content: normalizedContent,
        processing_status: 'completed',
        processed_at: new Date().toISOString(),
      });
      toast.success('Dados adicionados ao cérebro');
      reset();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao salvar dados');
    }
  };

  const importSpreadsheet = async (file?: File) => {
    if (!file) return;
    setIsParsing(true);
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) throw new Error('A planilha não possui abas');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], { defval: '' });
      const normalized = normalizeRows(rows);
      while (normalized.length > 1 && JSON.stringify(normalized).length > MAX_SERIALIZED_CHARS) {
        normalized.pop();
      }
      if (normalized.length === 0) throw new Error('A planilha não possui linhas de dados');

      const extractedContent = JSON.stringify(normalized, null, 2).slice(0, MAX_SERIALIZED_CHARS);
      await createSource.mutateAsync({
        product_id: productId,
        source_type: 'data',
        title: title.trim() || file.name.replace(/\.[^/.]+$/, ''),
        description: `${normalized.length} linhas importadas de ${file.name}`,
        data_category: category.trim() || 'planilha',
        data_json: {
          format: file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'spreadsheet',
          filename: file.name,
          sheet: sheetName,
          rows: normalized,
          truncated: rows.length > normalized.length,
        },
        extracted_content: extractedContent,
        processing_status: 'completed',
        processed_at: new Date().toISOString(),
      });
      toast.success(`${normalized.length} linhas adicionadas ao cérebro`);
      reset();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao importar planilha');
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-orange-500" />
            Dados estruturados
          </CardTitle>
          <CardDescription>
            Adicione tabelas, comparativos e informações estruturadas para contextualizar as respostas da IA.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="data-title">Título</Label>
              <Input id="data-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Tabela de planos" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="data-category">Categoria</Label>
              <Input id="data-category" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Ex.: preços, regiões, comparativo" />
            </div>
          </div>

          <Tabs defaultValue="manual">
            <TabsList>
              <TabsTrigger value="manual">Entrada manual</TabsTrigger>
              <TabsTrigger value="spreadsheet">CSV ou Excel</TabsTrigger>
            </TabsList>
            <TabsContent value="manual" className="space-y-3 pt-3">
              <Textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                rows={8}
                placeholder="Cole uma tabela, lista de valores, regras ou comparativo..."
              />
              <div className="flex justify-end">
                <Button onClick={saveManual} disabled={createSource.isPending}>
                  {createSource.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                  Adicionar dados
                </Button>
              </div>
            </TabsContent>
            <TabsContent value="spreadsheet" className="pt-3">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center hover:border-primary/50 hover:bg-muted/40">
                {isParsing ? <Loader2 className="mb-3 h-9 w-9 animate-spin text-primary" /> : <FileSpreadsheet className="mb-3 h-9 w-9 text-muted-foreground" />}
                <span className="font-medium">Selecione uma planilha</span>
                <span className="mt-1 text-xs text-muted-foreground">CSV, XLS ou XLSX · até {MAX_ROWS} linhas e {MAX_COLUMNS} colunas por importação</span>
                <input
                  type="file"
                  className="hidden"
                  accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={isParsing || createSource.isPending}
                  onChange={(event) => {
                    void importSpreadsheet(event.target.files?.[0]);
                    event.currentTarget.value = '';
                  }}
                />
              </label>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="font-semibold">Dados adicionados</h3>
        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : sources && sources.length > 0 ? (
          sources.map((source) => <KnowledgeSourceCard key={source.id} source={source} />)
        ) : (
          <Card className="border-dashed"><CardContent className="p-8 text-center text-muted-foreground">Nenhuma fonte de dados adicionada.</CardContent></Card>
        )}
      </div>
    </div>
  );
}
