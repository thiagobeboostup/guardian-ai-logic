import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Plus, Trash2, Loader2, CheckCircle2, Clock, Users, MessageSquare } from 'lucide-react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import AdminSidebar, { type AdminView, clientHue, ClientAvatar } from './AdminSidebar';
import OnboardingsManager from './OnboardingsManager';
import PipelineKanban from './PipelineKanban';
import ClientDetailView from './ClientDetailView';

interface AllowedEmail {
  id: string;
  email: string;
  created_at: string;
}

interface AdminPanelProps {
  adminEmail: string;
  onLogout: () => void;
}

interface DashboardStats {
  totalClients: number;
  totalConversations: number;
  completed: number;
  inProgress: number;
  byCategoria: Record<string, number>;
}

const COMPLETION_PATTERNS = [
  /["']?onboarding_completado["']?\s*:\s*true/i,
  /onboarding.completado/i,
  /\bonboarding completado\b/i,
];
const isCompleted = (text: string) => COMPLETION_PATTERNS.some((re) => re.test(text));

const AdminPanel = ({ adminEmail, onLogout }: AdminPanelProps) => {
  const [view, setView] = useState<AdminView>('dashboard');
  const [selectedClient, setSelectedClient] = useState<string | null>(null);

  return (
    <SidebarProvider>
      <AdminSidebar
        view={view}
        onViewChange={setView}
        selectedClient={selectedClient}
        onSelectClient={setSelectedClient}
        onLogout={onLogout}
      />
      <SidebarInset className="surface-sheen">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-border/40 bg-background/70 px-6 backdrop-blur-xl">
          <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
          <div className="h-5 w-px bg-border/60" />
          <nav className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Admin</span>
            <span className="text-muted-foreground/60">/</span>
            <span className="font-display font-medium tracking-tight text-foreground">
              {view === 'dashboard' && 'Dashboard'}
              {view === 'emails' && 'Emails autorizados'}
              {view === 'onboardings' && 'Onboardings'}
              {view === 'pipeline' && 'Pipeline'}
              {view === 'client' && 'Cliente'}
            </span>
            {view === 'client' && selectedClient && (
              <>
                <span className="text-muted-foreground/60">/</span>
                <span className="inline-flex items-center gap-2 rounded-md bg-secondary/60 px-2 py-0.5 text-xs font-medium">
                  <ClientAvatar email={selectedClient} size={16} />
                  {selectedClient}
                </span>
              </>
            )}
          </nav>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-8">
          <div className="mx-auto max-w-6xl">
            {view === 'dashboard' && <DashboardView />}
            {view === 'emails' && <EmailsView adminEmail={adminEmail} />}
            {view === 'onboardings' && <OnboardingsManager filterEmail={null} />}
            {view === 'pipeline' && (
              <PipelineKanban
                onOpenClient={(email) => {
                  setSelectedClient(email);
                  setView('client');
                }}
              />
            )}
            {view === 'client' && selectedClient && (
              <ClientDetailView
                email={selectedClient}
                onBack={() => {
                  setSelectedClient(null);
                  setView('pipeline');
                }}
              />
            )}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard: aggregate metrics across all conversations + per-client preview
// ─────────────────────────────────────────────────────────────────────────────

const DashboardView = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [topClients, setTopClients] = useState<{ email: string; count: number; lastActivity: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data: convs } = await supabase
        .from('conversations')
        .select('id, email, categoria, updated_at');
      const conversations = convs || [];

      const ids = conversations.map((c) => c.id);
      const messagesByConv: Record<string, { role: string; content: string }[]> = {};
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

      const clientsMap = new Map<string, { count: number; lastActivity: string }>();
      let completed = 0;
      const byCategoria: Record<string, number> = {};
      for (const c of conversations) {
        const email = (c.email || '').toLowerCase();
        const existing = clientsMap.get(email);
        if (existing) {
          existing.count += 1;
          if (c.updated_at > existing.lastActivity) existing.lastActivity = c.updated_at;
        } else {
          clientsMap.set(email, { count: 1, lastActivity: c.updated_at });
        }

        const msgs = messagesByConv[c.id] || [];
        const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
        if (lastAssistant && isCompleted(lastAssistant.content)) completed += 1;

        const cat = c.categoria || 'sin categoría';
        byCategoria[cat] = (byCategoria[cat] || 0) + 1;
      }

      setStats({
        totalClients: clientsMap.size,
        totalConversations: conversations.length,
        completed,
        inProgress: conversations.length - completed,
        byCategoria,
      });
      setTopClients(
        Array.from(clientsMap.entries())
          .map(([email, v]) => ({ email, ...v }))
          .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))
          .slice(0, 6),
      );
      setLoading(false);
    };
    load();
  }, []);

  if (loading || !stats) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const completionRate = stats.totalConversations
    ? Math.round((stats.completed / stats.totalConversations) * 100)
    : 0;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="glass-card relative overflow-hidden rounded-2xl p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-primary/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary/80">
              Panel general
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">
              {stats.totalClients} {stats.totalClients === 1 ? 'cliente activo' : 'clientes activos'}
            </h1>
            <p className="mt-2 max-w-lg text-sm text-muted-foreground">
              {stats.totalConversations} onboarding{stats.totalConversations === 1 ? '' : 's'} registrados ·{' '}
              {stats.completed} completado{stats.completed === 1 ? '' : 's'} ·{' '}
              {stats.inProgress} en progreso.
            </p>
          </div>
          <CompletionRing pct={completionRate} />
        </div>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          tone="violet"
          icon={<Users className="h-4 w-4" />}
          label="Clientes"
          value={stats.totalClients}
        />
        <StatCard
          tone="blue"
          icon={<MessageSquare className="h-4 w-4" />}
          label="Onboardings"
          value={stats.totalConversations}
        />
        <StatCard
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Completados"
          value={stats.completed}
        />
        <StatCard
          tone="amber"
          icon={<Clock className="h-4 w-4" />}
          label="En progreso"
          value={stats.inProgress}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {Object.keys(stats.byCategoria).length > 0 && (
          <section className="glass-card lg:col-span-2 rounded-2xl p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold tracking-tight">Distribución por rama</h2>
              <span className="text-xs text-muted-foreground">{stats.totalConversations} total</span>
            </div>
            <div className="space-y-3">
              {Object.entries(stats.byCategoria)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => {
                  const pct = Math.round((v / stats.totalConversations) * 100);
                  return (
                    <div key={k}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground/90">{k}</span>
                        <span className="text-muted-foreground">
                          {v} <span className="text-muted-foreground/60">· {pct}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary/70">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-primary/80 to-primary/40"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {topClients.length > 0 && (
          <section className="glass-card rounded-2xl p-6 lg:col-span-3">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold tracking-tight">Clientes recientes</h2>
              <span className="text-xs text-muted-foreground">últimos 6</span>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {topClients.map((c) => (
                <div
                  key={c.email}
                  className="hover-lift flex items-center gap-3 rounded-xl border border-border/50 bg-card/60 p-3"
                >
                  <ClientAvatar email={c.email} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.email}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.count} onboarding{c.count > 1 ? 's' : ''} ·{' '}
                      {new Date(c.lastActivity).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <span
                    className="h-8 w-1 rounded-full"
                    style={{ background: `hsl(${clientHue(c.email)} 70% 55%)` }}
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

const TONE_STYLES: Record<string, { bg: string; ring: string; text: string }> = {
  violet: { bg: 'bg-violet-500/10', ring: 'ring-violet-500/20', text: 'text-violet-300' },
  blue: { bg: 'bg-sky-500/10', ring: 'ring-sky-500/20', text: 'text-sky-300' },
  emerald: { bg: 'bg-emerald-500/10', ring: 'ring-emerald-500/20', text: 'text-emerald-300' },
  amber: { bg: 'bg-amber-500/10', ring: 'ring-amber-500/20', text: 'text-amber-300' },
};

const StatCard = ({
  icon,
  label,
  value,
  tone = 'violet',
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone?: keyof typeof TONE_STYLES;
}) => {
  const t = TONE_STYLES[tone];
  return (
    <div className="hover-lift glass-card rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${t.bg} ${t.ring} ${t.text}`}>
          {icon}
        </span>
      </div>
      <p className="mt-4 font-display text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
};

const CompletionRing = ({ pct }: { pct: number }) => (
  <div className="flex items-center gap-4">
    <div
      className="stat-ring relative flex h-20 w-20 items-center justify-center rounded-full"
      style={{ ['--pct' as never]: pct }}
    >
      <div className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-card">
        <span className="font-display text-lg font-semibold tabular-nums">{pct}%</span>
      </div>
    </div>
    <div>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Tasa</p>
      <p className="font-display text-sm font-medium">Completados</p>
    </div>
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Emails autorizados (CRUD)
// ─────────────────────────────────────────────────────────────────────────────

const EmailsView = ({ adminEmail }: { adminEmail: string }) => {
  const [emails, setEmails] = useState<AllowedEmail[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchEmails = async () => {
    try {
      const { data, error } = await supabase
        .from('allowed_emails')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setEmails(data || []);
    } catch (err) {
      console.error('Error fetching emails:', err);
      setError('Error al cargar los emails');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEmails();
  }, []);

  const validateEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!newEmail.trim()) return setError('Por favor, ingresa un email');
    if (!validateEmail(newEmail.trim())) return setError('Por favor, ingresa un email válido');
    if (emails.some((e) => e.email.toLowerCase() === newEmail.trim().toLowerCase())) {
      return setError('Este email ya está autorizado');
    }
    setIsAdding(true);
    try {
      const { error } = await supabase
        .from('allowed_emails')
        .insert({ email: newEmail.trim().toLowerCase() });
      if (error) throw error;
      setNewEmail('');
      await fetchEmails();
    } catch (err) {
      console.error('Error adding email:', err);
      setError('Error al agregar el email');
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteEmail = async (id: string, email: string) => {
    if (email.toLowerCase() === adminEmail.toLowerCase()) {
      setError('No puedes eliminar tu propio email');
      return;
    }
    setDeletingId(id);
    setError('');
    try {
      const { error } = await supabase.from('allowed_emails').delete().eq('id', id);
      if (error) throw error;
      await fetchEmails();
    } catch (err) {
      console.error('Error deleting email:', err);
      setError('Error al eliminar el email');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <section className="glass-card rounded-2xl p-6">
        <div className="mb-5">
          <h2 className="font-display text-lg font-semibold tracking-tight">Agregar email autorizado</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Los emails añadidos aquí podrán iniciar un onboarding.
          </p>
        </div>
        <form onSubmit={handleAddEmail} className="flex gap-2">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => {
              setNewEmail(e.target.value);
              setError('');
            }}
            placeholder="nuevo@email.com"
            className="flex-1 rounded-lg border border-border/70 bg-background/60 px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 transition focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/15"
            disabled={isAdding}
          />
          <button
            type="submit"
            disabled={isAdding || !newEmail.trim()}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:shadow-none"
          >
            {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Agregar
          </button>
        </form>
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      </section>

      <section className="glass-card rounded-2xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold tracking-tight">
            Emails autorizados
          </h2>
          <span className="rounded-full bg-secondary/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {emails.length}
          </span>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : emails.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Sin emails autorizados todavía.</p>
        ) : (
          <div className="space-y-1.5">
            {emails.map((item) => {
              const isSelf = item.email.toLowerCase() === adminEmail.toLowerCase();
              return (
                <div
                  key={item.id}
                  className="hover-lift flex items-center justify-between rounded-xl border border-border/40 bg-card/60 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ClientAvatar email={item.email} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.email}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Añadido {new Date(item.created_at).toLocaleDateString('es-ES')}
                      </p>
                    </div>
                    {isSelf && (
                      <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-primary">
                        Tú
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => handleDeleteEmail(item.id, item.email)}
                    disabled={deletingId === item.id || isSelf}
                    className="rounded-md p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                    title={isSelf ? 'No puedes eliminar tu propio email' : 'Eliminar'}
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default AdminPanel;
