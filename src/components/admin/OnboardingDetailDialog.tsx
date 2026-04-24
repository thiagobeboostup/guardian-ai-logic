import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, FileText, Download, Trash2, User, Bot, ExternalLink, AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from '@/hooks/use-toast';

export interface OnboardingRow {
  id: string;
  email: string;
  categoria: string | null;
  created_at: string;
  updated_at: string;
}

interface Message {
  id: string;
  role: string;
  content: string;
  created_at: string;
}

interface OpportunityInfo {
  opportunity_id: string | null;
  opportunity_data: Record<string, unknown> | null;
}

interface BriefRow {
  id: string;
  status: 'pending' | 'generating' | 'success' | 'partial' | 'failed';
  pdf_url: string | null;
  drive_file_url: string | null;
  slack_channel_name: string | null;
  steps: Record<string, { ok: boolean; error?: string }> | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

interface Props {
  onboarding: OnboardingRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

const OnboardingDetailDialog = ({ onboarding, open, onOpenChange, onDeleted }: Props) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [opportunity, setOpportunity] = useState<OpportunityInfo | null>(null);
  const [brief, setBrief] = useState<BriefRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open || !onboarding) return;
    const load = async () => {
      setLoading(true);
      const [msgRes, oppRes, briefRes] = await Promise.all([
        supabase
          .from('messages')
          .select('id, role, content, created_at')
          .eq('conversation_id', onboarding.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('allowed_emails')
          .select('opportunity_id, opportunity_data')
          .eq('email', onboarding.email.toLowerCase())
          .maybeSingle(),
        supabase
          .from('briefs')
          .select('id, status, pdf_url, drive_file_url, slack_channel_name, steps, error, created_at, updated_at')
          .eq('conversation_id', onboarding.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (msgRes.data) setMessages(msgRes.data);
      setOpportunity(
        oppRes.data
          ? {
              opportunity_id: oppRes.data.opportunity_id,
              opportunity_data: oppRes.data.opportunity_data as Record<string, unknown> | null,
            }
          : null,
      );
      setBrief((briefRes.data as BriefRow | null) ?? null);
      setLoading(false);
    };
    load();
  }, [open, onboarding]);

  if (!onboarding) return null;

  const handleGenerateBrief = async () => {
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-brief', {
        body: { conversationId: onboarding.id },
      });
      if (error) throw error;
      toast({
        title: data?.status === 'success' ? 'Brief generado' : 'Brief generado (parcial)',
        description: data?.pdfUrl ? 'PDF disponible' : 'Revisa el estado por pasos',
      });
      // Reload brief row
      const { data: fresh } = await supabase
        .from('briefs')
        .select('id, status, pdf_url, drive_file_url, slack_channel_name, steps, error, created_at, updated_at')
        .eq('conversation_id', onboarding.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setBrief((fresh as BriefRow | null) ?? null);
    } catch (err) {
      console.error(err);
      toast({ title: 'Error al generar brief', variant: 'destructive' });
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (format: 'json' | 'txt') => {
    const filename = `onboarding-${onboarding.email}-${onboarding.id.slice(0, 8)}.${format}`;
    let content = '';
    if (format === 'json') {
      content = JSON.stringify(
        {
          email: onboarding.email,
          categoria: onboarding.categoria,
          conversationId: onboarding.id,
          opportunity,
          messages,
        },
        null,
        2,
      );
    } else {
      content =
        `Onboarding: ${onboarding.email}\nCategoría: ${onboarding.categoria ?? '-'}\n` +
        `Inicio: ${onboarding.created_at}\n\n` +
        messages.map((m) => `[${m.role.toUpperCase()}] ${m.content}`).join('\n\n');
    }
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/plain',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      // Delete messages first (no DELETE policy may block — try anyway)
      await supabase.from('messages').delete().eq('conversation_id', onboarding.id);
      const { error } = await supabase.from('conversations').delete().eq('id', onboarding.id);
      if (error) throw error;
      toast({ title: 'Onboarding eliminado' });
      setConfirmDelete(false);
      onOpenChange(false);
      onDeleted?.();
    } catch (err) {
      console.error(err);
      toast({
        title: 'No se pudo eliminar',
        description: 'Verifica los permisos de la base de datos',
        variant: 'destructive',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              {onboarding.email}
              {onboarding.categoria && (
                <Badge variant="secondary">{onboarding.categoria}</Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              Iniciado: {new Date(onboarding.created_at).toLocaleString('es-ES')} · Última
              actividad: {new Date(onboarding.updated_at).toLocaleString('es-ES')}
            </DialogDescription>
          </DialogHeader>

          {/* Actions */}
          <div className="flex flex-wrap gap-2 border-b border-border/50 pb-3">
            <Button size="sm" onClick={handleGenerateBrief} disabled={generating}>
              {generating ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <FileText className="w-4 h-4 mr-2" />
              )}
              {brief ? 'Regenerar brief' : 'Generar brief'}
            </Button>
            {brief?.pdf_url && (
              <Button size="sm" variant="outline" asChild>
                <a href={brief.pdf_url} target="_blank" rel="noreferrer">
                  <ExternalLink className="w-4 h-4 mr-2" /> Ver PDF
                </a>
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => handleDownload('json')}>
              <Download className="w-4 h-4 mr-2" /> JSON
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleDownload('txt')}>
              <Download className="w-4 h-4 mr-2" /> TXT
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setConfirmDelete(true)}
              className="ml-auto"
            >
              <Trash2 className="w-4 h-4 mr-2" /> Eliminar
            </Button>
          </div>

          {/* Brief status */}
          {brief && <BriefStatusPanel brief={brief} />}

          {/* Opportunity info */}
          {opportunity?.opportunity_id && (
            <div className="bg-secondary/50 rounded-lg p-3 text-sm border border-border/50">
              <p className="font-medium mb-1">Opportunity</p>
              <p className="text-muted-foreground text-xs">ID: {opportunity.opportunity_id}</p>
              {opportunity.opportunity_data && (
                <pre className="text-xs text-muted-foreground mt-1 overflow-x-auto">
                  {JSON.stringify(opportunity.opportunity_data, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-2">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : messages.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Sin mensajes</p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role !== 'user' && (
                    <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4 text-primary" />
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary text-foreground'
                    }`}
                  >
                    {m.content}
                  </div>
                  {m.role === 'user' && (
                    <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este onboarding?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará la conversación y todos sus mensajes. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleting}
            >
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

const BRIEF_STEPS = [
  { key: 'claude', label: 'HTML (Claude)' },
  { key: 'pdf', label: 'PDF' },
  { key: 'drive', label: 'Google Drive' },
  { key: 'slack', label: 'Slack' },
  { key: 'gmail', label: 'Email' },
] as const;

const statusBadge = (status: BriefRow['status']) => {
  const styles: Record<BriefRow['status'], string> = {
    pending: 'bg-muted text-muted-foreground',
    generating: 'bg-primary/15 text-primary',
    success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    partial: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    failed: 'bg-destructive/15 text-destructive',
  };
  const labels: Record<BriefRow['status'], string> = {
    pending: 'Pendiente',
    generating: 'Generando…',
    success: 'Éxito',
    partial: 'Parcial',
    failed: 'Fallido',
  };
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${styles[status]}`}>
      {labels[status]}
    </span>
  );
};

const BriefStatusPanel = ({ brief }: { brief: BriefRow }) => (
  <div className="bg-secondary/40 rounded-lg p-3 border border-border/50 text-sm space-y-2">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="font-medium">Brief</span>
        {statusBadge(brief.status)}
        {brief.slack_channel_name && (
          <span className="text-xs text-muted-foreground">#{brief.slack_channel_name}</span>
        )}
      </div>
      <span className="text-xs text-muted-foreground">
        {new Date(brief.updated_at).toLocaleString('es-ES')}
      </span>
    </div>
    <div className="flex flex-wrap gap-1.5">
      {BRIEF_STEPS.map(({ key, label }) => {
        const step = brief.steps?.[key];
        if (!step) {
          return (
            <span key={key} className="text-[11px] rounded-md bg-background/60 border border-border/50 px-2 py-0.5 text-muted-foreground">
              {label}
            </span>
          );
        }
        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1 text-[11px] rounded-md border px-2 py-0.5 ${
              step.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                : 'bg-destructive/10 border-destructive/30 text-destructive'
            }`}
            title={step.error || ''}
          >
            {step.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
            {label}
          </span>
        );
      })}
    </div>
    {brief.error && (
      <p className="text-xs text-destructive break-words">
        <AlertCircle className="inline w-3 h-3 mr-1" />
        {brief.error}
      </p>
    )}
  </div>
);

export default OnboardingDetailDialog;
