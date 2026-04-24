import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ArrowLeft, MessageSquare, Calendar, Hash } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ClientAvatar, clientHue } from './AdminSidebar';
import OnboardingDetailDialog, { type OnboardingRow } from './OnboardingDetailDialog';

interface ConversationMeta extends OnboardingRow {
  messageCount: number;
  completed: boolean;
  lastUser: string;
  extractedData: Record<string, unknown> | null;
}

const COMPLETION_PATTERNS = [
  /["']?onboarding_completado["']?\s*:\s*true/i,
  /onboarding.completado/i,
  /\bonboarding completado\b/i,
];
const isCompleted = (t: string) => COMPLETION_PATTERNS.some((re) => re.test(t));

interface Props {
  email: string;
  onBack: () => void;
}

const ClientDetailView = ({ email, onBack }: Props) => {
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [opportunity, setOpportunity] = useState<{ id: string | null; data: Record<string, unknown> | null } | null>(null);
  const [selected, setSelected] = useState<OnboardingRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [convRes, oppRes] = await Promise.all([
        supabase
          .from('conversations')
          .select('id, email, categoria, created_at, updated_at, extracted_data')
          .eq('email', email.toLowerCase())
          .order('updated_at', { ascending: false }),
        supabase
          .from('allowed_emails')
          .select('opportunity_id, opportunity_data')
          .eq('email', email.toLowerCase())
          .maybeSingle(),
      ]);
      const convs = convRes.data || [];
      const ids = convs.map((c) => c.id);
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
      const enriched: ConversationMeta[] = convs.map((c) => {
        const msgs = byConv[c.id] || [];
        const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant')?.content || '';
        const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
        return {
          id: c.id,
          email: c.email,
          categoria: c.categoria,
          created_at: c.created_at,
          updated_at: c.updated_at,
          messageCount: msgs.length,
          completed: isCompleted(lastAssistant),
          lastUser,
          extractedData: (c.extracted_data as Record<string, unknown> | null) ?? null,
        };
      });
      setConversations(enriched);
      setOpportunity(
        oppRes.data
          ? { id: oppRes.data.opportunity_id, data: oppRes.data.opportunity_data as Record<string, unknown> | null }
          : null,
      );
      setLoading(false);
    };
    load();
  }, [email]);

  const stats = useMemo(() => {
    const total = conversations.length;
    const completed = conversations.filter((c) => c.completed).length;
    const categorias = Array.from(new Set(conversations.map((c) => c.categoria).filter(Boolean))) as string[];
    const firstSeen = conversations.length
      ? [...conversations].sort((a, b) => a.created_at.localeCompare(b.created_at))[0].created_at
      : null;
    const lastActivity = conversations[0]?.updated_at ?? null;
    return { total, completed, categorias, firstSeen, lastActivity };
  }, [conversations]);

  const mergedExtracted = useMemo(() => {
    // Consolidate extracted_data across conversations — most recent non-empty wins per key.
    const merged: Record<string, unknown> = {};
    const sortedOldestFirst = [...conversations].sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    for (const c of sortedOldestFirst) {
      if (!c.extractedData) continue;
      for (const [k, v] of Object.entries(c.extractedData)) {
        if (v === null || v === undefined || v === '') continue;
        if (Array.isArray(v) && v.length === 0) continue;
        merged[k] = v;
      }
    }
    return merged;
  }, [conversations]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const hue = clientHue(email);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
        <ArrowLeft className="mr-1 h-4 w-4" /> Volver
      </Button>

      {/* Header */}
      <div
        className="relative overflow-hidden rounded-2xl border border-border/50 p-6"
        style={{
          background: `linear-gradient(135deg, hsl(${hue} 70% 55% / 0.12), hsl(${hue} 70% 55% / 0.02))`,
        }}
      >
        <div className="flex items-start gap-4">
          <div className="shrink-0">
            <ClientAvatar email={email} size={64} />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight truncate">{email}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {stats.categorias.map((c) => (
                <Badge key={c} variant="secondary" className="text-xs">{c}</Badge>
              ))}
              {stats.firstSeen && (
                <span className="inline-flex items-center gap-1 text-xs">
                  <Calendar className="h-3 w-3" />
                  Primer contacto: {new Date(stats.firstSeen).toLocaleDateString('es-ES')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatMini icon={<MessageSquare className="h-3.5 w-3.5" />} label="Onboardings" value={stats.total} />
          <StatMini icon={<Hash className="h-3.5 w-3.5" />} label="Completados" value={stats.completed} />
          <StatMini
            icon={<Calendar className="h-3.5 w-3.5" />}
            label="Última actividad"
            value={stats.lastActivity ? new Date(stats.lastActivity).toLocaleDateString('es-ES') : '—'}
          />
          <StatMini
            icon={<Hash className="h-3.5 w-3.5" />}
            label="Opportunity"
            value={opportunity?.id ? opportunity.id.slice(0, 8) + '…' : '—'}
          />
        </div>
      </div>

      {/* Extracted data consolidated */}
      {Object.keys(mergedExtracted).length > 0 && (
        <section className="rounded-2xl border border-border/50 bg-secondary/20 p-5">
          <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Datos extraídos (consolidado)
          </h2>
          <ExtractedDataBlock data={mergedExtracted} />
        </section>
      )}

      {/* Conversations timeline */}
      <section>
        <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Conversaciones ({conversations.length})
        </h2>
        <div className="space-y-2">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelected(c);
                setDialogOpen(true);
              }}
              className="group flex w-full items-center gap-4 rounded-xl border border-border/50 bg-background/80 p-4 text-left transition-all hover:border-primary/40 hover:bg-background"
            >
              <div className="w-1 h-10 rounded-full" style={{ background: `hsl(${hue} 70% 55%)` }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {c.categoria && <Badge variant="outline" className="text-[10px]">{c.categoria}</Badge>}
                  {c.completed ? (
                    <Badge className="bg-emerald-500/15 text-emerald-600 border-0 text-[10px]">Completado</Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">En progreso</Badge>
                  )}
                  <span className="text-[11px] text-muted-foreground">
                    {c.messageCount} mensajes · {new Date(c.updated_at).toLocaleString('es-ES')}
                  </span>
                </div>
                {c.lastUser && (
                  <p className="mt-1.5 line-clamp-1 text-xs text-muted-foreground">
                    <span className="text-foreground/80">Última respuesta:</span> {c.lastUser}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      </section>

      <OnboardingDetailDialog
        onboarding={selected}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
};

const StatMini = ({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
}) => (
  <div className="rounded-xl border border-border/40 bg-background/70 px-3 py-2">
    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
      {icon}
      {label}
    </div>
    <p className="mt-0.5 text-sm font-semibold">{value}</p>
  </div>
);

const ExtractedDataBlock = ({ data }: { data: Record<string, unknown> }) => {
  const entries = Object.entries(data);
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
      {entries.map(([k, v]) => (
        <div key={k} className="flex flex-col gap-0.5 border-b border-border/30 py-1.5 last:border-b-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{k}</span>
          <span className="text-xs text-foreground/90 break-words">
            {typeof v === 'string' ? v : JSON.stringify(v)}
          </span>
        </div>
      ))}
    </div>
  );
};

export default ClientDetailView;
