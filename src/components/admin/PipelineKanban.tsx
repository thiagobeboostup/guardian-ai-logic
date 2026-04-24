import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, MessageSquare, Clock, CheckCircle2, Snowflake } from 'lucide-react';
import { ClientAvatar } from './AdminSidebar';
import OnboardingDetailDialog, { type OnboardingRow } from './OnboardingDetailDialog';
import { Badge } from '@/components/ui/badge';

type Stage = 'new' | 'in_progress' | 'completed' | 'stale';

interface Row extends OnboardingRow {
  messageCount: number;
  lastAssistant: string;
  lastUser: string;
  stage: Stage;
}

const COMPLETION_PATTERNS = [
  /["']?onboarding_completado["']?\s*:\s*true/i,
  /onboarding.completado/i,
  /\bonboarding completado\b/i,
  /hemos terminado.*onboarding/i,
  /onboarding.*finalizado/i,
];
const isCompleted = (text: string) => COMPLETION_PATTERNS.some((re) => re.test(text));

const STAGE_DEFS: { key: Stage; title: string; description: string; accent: string; icon: React.ReactNode }[] = [
  {
    key: 'new',
    title: 'Nuevos',
    description: 'Llegaron en las últimas 24 horas',
    accent: 'text-sky-500',
    icon: <MessageSquare className="h-4 w-4" />,
  },
  {
    key: 'in_progress',
    title: 'En progreso',
    description: 'Conversación activa, aún no cerraron',
    accent: 'text-primary',
    icon: <Clock className="h-4 w-4" />,
  },
  {
    key: 'completed',
    title: 'Completados',
    description: 'Onboarding terminado, listo para brief',
    accent: 'text-emerald-500',
    icon: <CheckCircle2 className="h-4 w-4" />,
  },
  {
    key: 'stale',
    title: 'Sin actividad',
    description: '>7 días sin movimiento',
    accent: 'text-amber-500',
    icon: <Snowflake className="h-4 w-4" />,
  },
];

const classify = (row: {
  updated_at: string;
  created_at: string;
  lastAssistant: string;
  messageCount: number;
}): Stage => {
  if (isCompleted(row.lastAssistant)) return 'completed';
  const hoursSinceUpdate = (Date.now() - new Date(row.updated_at).getTime()) / 3_600_000;
  const hoursSinceCreate = (Date.now() - new Date(row.created_at).getTime()) / 3_600_000;
  if (hoursSinceUpdate > 7 * 24) return 'stale';
  if (hoursSinceCreate < 24) return 'new';
  return 'in_progress';
};

interface Props {
  onOpenClient?: (email: string) => void;
}

const PipelineKanban = ({ onOpenClient }: Props) => {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<OnboardingRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data: convs } = await supabase
        .from('conversations')
        .select('id, email, categoria, created_at, updated_at')
        .order('updated_at', { ascending: false });
      const conversations = convs || [];
      const ids = conversations.map((c) => c.id);
      const byConv: Record<string, { role: string; content: string }[]> = {};
      if (ids.length) {
        const { data: msgs } = await supabase
          .from('messages')
          .select('conversation_id, role, content, created_at')
          .in('conversation_id', ids)
          .order('created_at', { ascending: true });
        for (const m of msgs || []) {
          (byConv[m.conversation_id] ??= []).push({ role: m.role, content: m.content });
        }
      }
      const enriched: Row[] = conversations.map((c) => {
        const msgs = byConv[c.id] || [];
        const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant')?.content || '';
        const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
        const base = { ...c, messageCount: msgs.length, lastAssistant, lastUser };
        return { ...base, stage: classify(base) };
      });
      setRows(enriched);
      setLoading(false);
    };
    load();
  }, []);

  const grouped = useMemo(() => {
    const map: Record<Stage, Row[]> = { new: [], in_progress: [], completed: [], stale: [] };
    for (const r of rows) map[r.stage].push(r);
    return map;
  }, [rows]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Pipeline</h1>
        <p className="text-sm text-muted-foreground">
          Estado en vivo de cada onboarding. Click en una tarjeta para abrir el detalle.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STAGE_DEFS.map(({ key, title, description, accent, icon }) => {
          const items = grouped[key];
          return (
            <div
              key={key}
              className="flex flex-col rounded-2xl border border-border/50 bg-secondary/20 backdrop-blur-sm"
            >
              <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className={accent}>{icon}</span>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="text-[11px] text-muted-foreground">{description}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs">
                  {items.length}
                </Badge>
              </div>
              <div className="flex flex-col gap-2 p-3 max-h-[65vh] overflow-y-auto">
                {items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">—</p>
                ) : (
                  items.map((row) => (
                    <PipelineCard
                      key={row.id}
                      row={row}
                      onOpen={() => {
                        setSelected(row);
                        setDialogOpen(true);
                      }}
                      onOpenClient={onOpenClient}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <OnboardingDetailDialog
        onboarding={selected}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
};

const PipelineCard = ({
  row,
  onOpen,
  onOpenClient,
}: {
  row: Row;
  onOpen: () => void;
  onOpenClient?: (email: string) => void;
}) => {
  const preview = row.lastUser || row.lastAssistant;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group text-left rounded-xl border border-border/50 bg-background/80 p-3 transition-all hover:border-primary/40 hover:bg-background"
    >
      <div className="flex items-start gap-2.5">
        <ClientAvatar email={row.email} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="truncate text-sm font-medium"
              onClick={(e) => {
                if (!onOpenClient) return;
                e.stopPropagation();
                onOpenClient(row.email);
              }}
            >
              {row.email}
            </span>
          </div>
          {row.categoria && (
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {row.categoria}
            </p>
          )}
          {preview && (
            <p className="mt-1.5 line-clamp-2 text-[11px] text-muted-foreground/90">
              {preview}
            </p>
          )}
          <div className="mt-2 flex items-center gap-3 text-[10px] text-muted-foreground/70">
            <span>{row.messageCount} msgs</span>
            <span>·</span>
            <span>{new Date(row.updated_at).toLocaleDateString('es-ES')}</span>
          </div>
        </div>
      </div>
    </button>
  );
};

export default PipelineKanban;
