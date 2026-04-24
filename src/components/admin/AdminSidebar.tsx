import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { LayoutDashboard, Mail, MessagesSquare, LogOut, Sparkles, Kanban } from 'lucide-react';
import logo from '@/assets/logo.png';

export type AdminView = 'dashboard' | 'emails' | 'onboardings' | 'pipeline' | 'client';

interface ClientRow {
  email: string;
  count: number;
  lastActivity: string;
}

interface AdminSidebarProps {
  view: AdminView;
  onViewChange: (v: AdminView) => void;
  selectedClient: string | null;
  onSelectClient: (email: string | null) => void;
  onLogout: () => void;
  refreshKey?: number;
}

// Deterministic hue from an email so each client keeps the same color.
export const clientHue = (email: string): number => {
  let h = 0;
  for (let i = 0; i < email.length; i++) {
    h = (h * 31 + email.charCodeAt(i)) >>> 0;
  }
  return h % 360;
};

export const clientInitials = (email: string): string => {
  const [user] = email.split('@');
  if (!user) return '??';
  const parts = user.split(/[._-]/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return user.slice(0, 2).toUpperCase();
};

const AdminSidebar = ({
  view,
  onViewChange,
  selectedClient,
  onSelectClient,
  onLogout,
  refreshKey,
}: AdminSidebarProps) => {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const fetchClients = async () => {
      const { data, error } = await supabase
        .from('conversations')
        .select('email, updated_at')
        .order('updated_at', { ascending: false });

      if (cancelled) return;
      if (error) {
        console.error('Error fetching clients:', error);
        setInitialLoading(false);
        return;
      }

      const byEmail = new Map<string, ClientRow>();
      for (const row of data || []) {
        const email = (row.email || '').toLowerCase();
        if (!email) continue;
        const existing = byEmail.get(email);
        if (existing) {
          existing.count += 1;
        } else {
          byEmail.set(email, { email, count: 1, lastActivity: row.updated_at });
        }
      }
      setClients(Array.from(byEmail.values()));
      setInitialLoading(false);
    };
    fetchClients();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  const loading = initialLoading;

  return (
    <Sidebar className="border-r border-sidebar-border/70">
      <SidebarHeader className="border-b border-sidebar-border/70 px-3 py-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="absolute inset-0 rounded-xl bg-primary/20 blur-md" />
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary/30 to-primary/5 ring-1 ring-primary/30">
              <img src={logo} alt="Logo" className="h-5 w-auto" />
            </div>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-display text-sm font-semibold tracking-tight">Guardian</span>
            <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              Admin
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1 pt-3">
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
            Workspace
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <NavItem
                icon={<LayoutDashboard className="h-4 w-4" />}
                label="Dashboard"
                active={view === 'dashboard'}
                onClick={() => {
                  onSelectClient(null);
                  onViewChange('dashboard');
                }}
              />
              <NavItem
                icon={<Kanban className="h-4 w-4" />}
                label="Pipeline"
                active={view === 'pipeline'}
                onClick={() => {
                  onSelectClient(null);
                  onViewChange('pipeline');
                }}
              />
              <NavItem
                icon={<MessagesSquare className="h-4 w-4" />}
                label="Onboardings"
                active={view === 'onboardings' && !selectedClient}
                onClick={() => {
                  onSelectClient(null);
                  onViewChange('onboardings');
                }}
              />
              <NavItem
                icon={<Mail className="h-4 w-4" />}
                label="Emails autorizados"
                active={view === 'emails'}
                onClick={() => {
                  onSelectClient(null);
                  onViewChange('emails');
                }}
              />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <div className="my-3 h-px divider-soft" />

        <SidebarGroup>
          <div className="flex items-center justify-between px-2 pb-1">
            <SidebarGroupLabel className="p-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
              Clientes
            </SidebarGroupLabel>
            {clients.length > 0 && (
              <span className="text-[10px] font-medium text-muted-foreground/70">
                {clients.length}
              </span>
            )}
          </div>
          <SidebarGroupContent>
            <SidebarMenu>
              {loading ? (
                <div className="flex flex-col gap-1.5 px-2 py-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-8 animate-pulse rounded-md bg-sidebar-accent/40"
                    />
                  ))}
                </div>
              ) : clients.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-accent/50">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <p className="text-xs text-muted-foreground">Sin clientes aún</p>
                </div>
              ) : (
                clients.map((c) => (
                  <SidebarMenuItem key={c.email}>
                    <SidebarMenuButton
                      isActive={selectedClient === c.email}
                      onClick={() => {
                        onSelectClient(c.email);
                        onViewChange('client');
                      }}
                      title={c.email}
                      className="group h-9 gap-2.5 rounded-lg px-2"
                    >
                      <ClientAvatar email={c.email} />
                      <span className="flex-1 truncate text-sm">{c.email}</span>
                      {c.count > 1 && (
                        <span className="rounded-md bg-sidebar-accent/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {c.count}
                        </span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/70 p-2">
        <SidebarMenu>
          <NavItem
            icon={<LogOut className="h-4 w-4" />}
            label="Cerrar sesión"
            onClick={onLogout}
            muted
          />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};

const NavItem = ({
  icon,
  label,
  active,
  onClick,
  muted,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  muted?: boolean;
}) => (
  <SidebarMenuItem>
    <SidebarMenuButton
      isActive={active}
      onClick={onClick}
      className={`h-9 rounded-lg gap-2.5 px-2 transition-all ${
        muted ? 'text-muted-foreground hover:text-foreground' : ''
      }`}
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
          active
            ? 'bg-primary/20 text-primary ring-1 ring-primary/30'
            : 'bg-sidebar-accent/60 text-muted-foreground group-hover/menu-button:text-foreground'
        }`}
      >
        {icon}
      </span>
      <span className="text-sm font-medium">{label}</span>
    </SidebarMenuButton>
  </SidebarMenuItem>
);

export const ClientAvatar = ({ email, size = 24 }: { email: string; size?: number }) => {
  const hue = clientHue(email);
  return (
    <span
      className="flex flex-shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-white shadow-sm"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, hsl(${hue} 75% 55%), hsl(${(hue + 30) % 360} 65% 40%))`,
      }}
    >
      {clientInitials(email)}
    </span>
  );
};

export default AdminSidebar;
