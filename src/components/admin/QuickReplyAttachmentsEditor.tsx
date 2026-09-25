import { useRef, useState } from 'react';
import { Paperclip, Mic, X, FileText, Image as ImageIcon, Video as VideoIcon, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMediaUpload } from '@/hooks/useMediaUpload';
import { AudioRecorder } from '@/components/seller/inbox/AudioRecorder';
import { useToast } from '@/hooks/use-toast';
import type { MediaPayload } from '@/components/seller/inbox/MediaAttachment';

interface Props {
  value: MediaPayload[];
  onChange: (next: MediaPayload[]) => void;
  disabled?: boolean;
}

const MAX_FILES = 5;

function formatBytes(n?: number | null) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function QuickReplyAttachmentsEditor({ value, onChange, disabled }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { uploadOne } = useMediaUpload();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);

  const canAdd = value.length < MAX_FILES;

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    if (value.length + files.length > MAX_FILES) {
      toast({ title: `Máximo de ${MAX_FILES} anexos`, variant: 'destructive' });
      return;
    }
    setBusy(true);
    const next = [...value];
    try {
      for (const file of files) {
        try {
          const { media } = await uploadOne(file);
          next.push(media);
        } catch (e: any) {
          toast({ title: `Falha ao enviar "${file.name}"`, description: e?.message, variant: 'destructive' });
        }
      }
      onChange(next);
    } finally {
      setBusy(false);
    }
  };

  const handleAudio = async (blob: Blob, durationMs: number) => {
    setRecording(false);
    const file = new File([blob], `audio-${Date.now()}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`, {
      type: blob.type || 'audio/webm',
    });
    setBusy(true);
    try {
      const { media } = await uploadOne(file, { kind: 'audio', durationMs, asVoiceNote: true });
      onChange([...value, { ...media, voice: true }]);
    } catch (e: any) {
      toast({ title: 'Falha ao enviar áudio', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const remove = (idx: number) => onChange(value.filter((_, i) => i !== idx));

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void addFiles(files);
        }}
      />

      {recording ? (
        <AudioRecorder onConfirm={handleAudio} onCancel={() => setRecording(false)} disabled={busy} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || busy || !canAdd}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Paperclip className="h-4 w-4 mr-2" />}
            Anexar arquivo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || busy || !canAdd}
            onClick={() => setRecording(true)}
          >
            <Mic className="h-4 w-4 mr-2" />
            Gravar áudio
          </Button>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Até {MAX_FILES} arquivos (áudio, imagem, vídeo, PDF e documentos). Serão enviados junto com o texto.
      </p>

      {value.length > 0 && (
        <div className="space-y-2">
          {value.map((m, idx) => (
            <div key={idx} className="flex items-center gap-2 border border-border rounded-lg p-2 bg-muted/40">
              <div className="h-10 w-10 rounded bg-background flex items-center justify-center shrink-0">
                {m.kind === 'image' ? (
                  m.url ? <img src={m.url} alt={m.filename ?? 'anexo'} className="h-10 w-10 object-cover rounded" /> : <ImageIcon className="h-5 w-5" />
                ) : m.kind === 'video' ? (
                  <VideoIcon className="h-5 w-5 text-muted-foreground" />
                ) : m.kind === 'audio' ? (
                  <Mic className="h-5 w-5 text-primary" />
                ) : (
                  <FileText className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{m.filename || m.kind}</p>
                {m.kind === 'audio' && m.url ? (
                  <audio src={m.url} controls className="h-7 w-full mt-1" />
                ) : (
                  <p className="text-[11px] text-muted-foreground">{formatBytes(m.size_bytes)}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => remove(idx)}
                className="p-1 rounded hover:bg-destructive/10 text-destructive"
                aria-label="Remover anexo"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
