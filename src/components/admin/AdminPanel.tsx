import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Plus, Trash2, Loader2, CheckCircle2, Clock, Users, MessageSquare } from 'lucide-react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import AdminSidebar, { type AdminView, clientHue } from './AdminSidebar';
import OnboardingsManager from './OnboardingsManager';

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
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);

  return (
    <SidebarProvider>
      <AdminSidebar
        view={view}
        onViewChange={setView}
        selectedClient={selectedClient}
        onSelectClient={setSelectedClient}
        onLogout={onLogout}
        refreshKey={sidebarRefreshKey}
      />
      <SidebarInset>
        <header className="flex items-center gap-3 h-14 border-b border-border/50 px-4 sticky top-0 bg-background z-10">
          <SidebarTrigger />
          <h1 className="font-display text-lg font-semibold">
            {view === 'dashboard' && 'Dashboard'}
            {view === 'emails' && 'Emails autorizados'}
            {view === 'onboardings' && (selectedClient ? `Onboardings · ${selectedClient}` : 'Onboardings')}
          </h1>
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto">
            {view === 'dashboard' && <DashboardView onRefreshSidebar={() => setSidebarRefreshKey((k) => k + 1)} />}
            {view === 'emails' && <EmailsView adminEmail={adminEmail} />}
            {view === 'onboardings' && <OnboardingsManager filterEmail={selectedClient} />}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard: aggregate metrics across all conversations + per-client preview
// ─────────────────────────────────────────────────────────────────────────────

const DashboardView = ({ onRefreshSidebar }: { onRefreshSidebar: () => void }) => {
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
      onRefreshSidebar();
    };
    load();
  }, [onRefreshSidebar]);

  if (loading || !stats) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={<Users className="w-4 h-4" />} label="Clientes" value={stats.totalClients} />
        <StatCard icon={<MessageSquare className="w-4 h-4" />} label="Onboardings" value={stats.totalConversations} />
        <StatCard icon={<CheckCircle2 className="w-4 h-4 text-primary" />} label="Completados" value={stats.completed} />
        <StatCard icon={<Clock className="w-4 h-4 text-muted-foreground" />} label="En progreso" value={stats.inProgress} />
      </div>

      {Object.keys(stats.byCategoria).length > 0 && (
        <div className="bg-secondary/40 rounded-xl p-4 border border-border/50">
          <h2 className="text-sm font-medium text-muted-foreground mb-3">Distribución por rama</h2>
          <div className="flex flex-wrap gap-2">
            {Object.entries(stats.byCategoria).map(([k, v]) => (
              <span
                key={k}
                className="inline-flex items-center gap-2 rounded-md bg-background px-3 py-1 text-sm border border-border/50"
              >
                {k} <span className="text-muted-foreground">· {v}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {topClients.length > 0 && (
        <div className="bg-secondary/40 rounded-xl p-4 border border-border/50">
          <h2 className="text-sm font-medium text-muted-foreground mb-3">Clientes recientes</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {topClients.map((c) => (
              <div
                key={c.email}
                className="flex items-center gap-3 rounded-lg bg-background px-3 py-2 border border-border/50"
              >
                <span
                  className="h-3 w-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: `hsl(${clientHue(c.email)} 70% 55%)` }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{c.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.count} onboarding{c.count > 1 ? 's' : ''} · última actividad{' '}
                    {new Date(c.lastActivity).toLocaleDateString('es-ES')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const StatCard = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) => (
  <div className="bg-secondary/50 rounded-xl p-4 border border-border/50">
    <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
      {icon}
      {label}
    </div>
    <p className="text-2xl font-semibold">{value}</p>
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
    <div className="space-y-6 max-w-2xl">
      <div className="bg-secondary/50 rounded-xl p-6 border border-border/50">
        <h2 className="text-lg font-medium mb-4">Agregar email autorizado</h2>
        <form onSubmit={handleAddEmail} className="flex gap-3">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => {
              setNewEmail(e.target.value);
              setError('');
            }}
            placeholder="nuevo@email.com"
            className="flex-1 bg-background border border-border rounded-lg px-4 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
            disabled={isAdding}
          />
          <button
            type="submit"
            disabled={isAdding || !newEmail.trim()}
            className="flex items-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground font-medium rounded-lg px-4 py-2.5 transition-colors"
          >
            {isAdding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Agregar
          </button>
        </form>
        {error && <p className="text-sm text-destructive mt-2">{error}</p>}
      </div>

      <div className="bg-secondary/50 rounded-xl p-6 border border-border/50">
        <h2 className="text-lg font-medium mb-4">Emails autorizados ({emails.length})</h2>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : emails.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No hay emails autorizados</p>
        ) : (
          <div className="space-y-2">
            {emails.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between bg-background rounded-lg px-4 py-3 border border-border/30"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-2.5 w-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: `hsl(${clientHue(item.email)} 70% 55%)` }}
                  />
                  <div>
                    <p className="text-foreground">{item.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Agregado: {new Date(item.created_at).toLocaleDateString('es-ES')}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteEmail(item.id, item.email)}
                  disabled={deletingId === item.id || item.email.toLowerCase() === adminEmail.toLowerCase()}
                  className="p-2 text-muted-foreground hover:text-destructive disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  title={
                    item.email.toLowerCase() === adminEmail.toLowerCase()
                      ? 'No puedes eliminar tu propio email'
                      : 'Eliminar'
                  }
                >
                  {deletingId === item.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPanel;
