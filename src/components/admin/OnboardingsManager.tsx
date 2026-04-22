import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, Search, CheckCircle2, Clock, MessageSquare, Users } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import OnboardingDetailDialog, { type OnboardingRow } from './OnboardingDetailDialog';

interface ConversationWithMeta extends OnboardingRow {
  messageCount: number;
  completed: boolean;
  opportunity_id: string | null;
}

const COMPLETION_PATTERNS = [
  /["']?onboarding_completado["']?\s*:\s*true/i,
  /onboarding.completado/i,
  /\bonboarding completado\b/i,
];

const isCompleted = (text: string) => COMPLETION_PATTERNS.some((re) => re.test(text));

interface OnboardingsManagerProps {
  filterEmail?: string | null;
}

const OnboardingsManager = ({ filterEmail = null }: OnboardingsManagerProps = {}) => {
  const [rows, setRows] = useState<ConversationWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategoria, setFilterCategoria] = useState<string>('all');
  const [filterEstado, setFilterEstado] = useState<string>('all');
  const [selected, setSelected] = useState<OnboardingRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data: convs, error } = await supabase
        .from('conversations')
        .select('id, email, categoria, created_at, updated_at')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      const conversations = convs || [];

      const ids = conversations.map((c) => c.id);
      let messagesByConv: Record<string, { role: string; content: string }[]> = {};
      if (ids.length) {
        const { data: msgs } = await supabase
          .from('messages')
          .select('conversation_id, role, content, created_at')
          .in('conversation_id', ids)
          .order('created_at', { ascending: true });
        for (const m of msgs || []) {
          (messagesByConv[m.conversation_id] ??= []).push({ role: m.role, content: m.content });
        }
      }

      const emails = Array.from(new Set(conversations.map((c) => c.email.toLowerCase())));
      const opportunityByEmail: Record<string, string | null> = {};
      if (emails.length) {
        const { data: ae } = await supabase
          .from('allowed_emails')
          .select('email, opportunity_id')
          .in('email', emails);
        for (const a of ae || []) {
          opportunityByEmail[a.email.toLowerCase()] = a.opportunity_id;
        }
      }

      const enriched: ConversationWithMeta[] = conversations.map((c) => {
        const msgs = messagesByConv[c.id] || [];
        const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
        return {
          ...c,
          messageCount: msgs.length,
          completed: lastAssistant ? isCompleted(lastAssistant.content) : false,
          opportunity_id: opportunityByEmail[c.email.toLowerCase()] ?? null,
        };
      });
      setRows(enriched);
    } catch (err) {
      console.error('Error loading onboardings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const categorias = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => r.categoria && s.add(r.categoria));
    return Array.from(s).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterEmail && r.email.toLowerCase() !== filterEmail.toLowerCase()) return false;
      if (search && !r.email.toLowerCase().includes(search.toLowerCase())) return false;
      if (filterCategoria !== 'all' && r.categoria !== filterCategoria) return false;
      if (filterEstado === 'completed' && !r.completed) return false;
      if (filterEstado === 'in_progress' && r.completed) return false;
      return true;
    });
  }, [rows, search, filterCategoria, filterEstado, filterEmail]);

  const stats = useMemo(() => {
    const total = rows.length;
    const completed = rows.filter((r) => r.completed).length;
    const inProgress = total - completed;
    const byCat: Record<string, number> = {};
    rows.forEach((r) => {
      const k = r.categoria ?? 'sin categoría';
      byCat[k] = (byCat[k] || 0) + 1;
    });
    return { total, completed, inProgress, byCat };
  }, [rows]);

  return (
    <div className="space-y-6">
      {/* Métricas */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard icon={<Users className="h-4 w-4" />} label="Total" value={stats.total} />
        <StatCard
          icon={<CheckCircle2 className="h-4 w-4 text-primary" />}
          label="Completados"
          value={stats.completed}
        />
        <StatCard
          icon={<Clock className="h-4 w-4 text-muted-foreground" />}
          label="En progreso"
          value={stats.inProgress}
        />
        <StatCard
          icon={<MessageSquare className="h-4 w-4" />}
          label="Categorías"
          value={Object.keys(stats.byCat).length}
        />
      </div>

      {/* Distribución */}
      {Object.keys(stats.byCat).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(stats.byCat).map(([k, v]) => (
            <span
              key={k}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3 py-1 text-xs font-medium"
            >
              {k}
              <span className="text-muted-foreground">· {v}</span>
            </span>
          ))}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por email..."
            className="border-border/50 bg-card/60 pl-9 focus-visible:ring-primary/30"
          />
        </div>
        <Select value={filterCategoria} onValueChange={setFilterCategoria}>
          <SelectTrigger className="md:w-48">
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {categorias.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterEstado} onValueChange={setFilterEstado}>
          <SelectTrigger className="md:w-48">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            <SelectItem value="completed">Completados</SelectItem>
            <SelectItem value="in_progress">En progreso</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabla */}
      <div className="glass-card overflow-hidden rounded-2xl">
        {loading ? (
          <div className="flex items-center justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-14 text-center text-sm text-muted-foreground">No se encontraron onboardings</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-center">Mensajes</TableHead>
                <TableHead>Inicio</TableHead>
                <TableHead>Última actividad</TableHead>
                <TableHead>Opportunity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow
                  key={r.id}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelected(r);
                    setDialogOpen(true);
                  }}
                >
                  <TableCell className="font-medium">{r.email}</TableCell>
                  <TableCell>
                    {r.categoria ? (
                      <Badge variant="secondary">{r.categoria}</Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {r.completed ? (
                      <Badge className="bg-primary/15 text-primary hover:bg-primary/20 border-0">
                        Completado
                      </Badge>
                    ) : (
                      <Badge variant="outline">En progreso</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-center">{r.messageCount}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleDateString('es-ES')}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(r.updated_at).toLocaleString('es-ES')}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.opportunity_id ? (
                      <span className="font-mono">{r.opportunity_id.slice(0, 10)}…</span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <OnboardingDetailDialog
        onboarding={selected}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onDeleted={load}
      />
    </div>
  );
};

const StatCard = ({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) => (
  <div className="glass-card hover-lift rounded-2xl p-4">
    <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
      {icon}
      {label}
    </div>
    <p className="font-display text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
  </div>
);

export default OnboardingsManager;
