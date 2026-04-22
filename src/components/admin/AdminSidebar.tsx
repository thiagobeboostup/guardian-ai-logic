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
import { LayoutDashboard, Mail, MessagesSquare, LogOut } from 'lucide-react';
import logo from '@/assets/logo.png';

export type AdminView = 'dashboard' | 'emails' | 'onboardings';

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
const clientHue = (email: string): number => {
  let h = 0;
  for (let i = 0; i < email.length; i++) {
    h = (h * 31 + email.charCodeAt(i)) >>> 0;
  }
  return h % 360;
};

const clientDotStyle = (email: string): React.CSSProperties => ({
  backgroundColor: `hsl(${clientHue(email)} 70% 55%)`,
});

const AdminSidebar = ({
  view,
  onViewChange,
  selectedClient,
  onSelectClient,
  onLogout,
  refreshKey,
}: AdminSidebarProps) => {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchClients = async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('conversations')
        .select('email, updated_at')
        .order('updated_at', { ascending: false });

      if (error) {
        console.error('Error fetching clients:', error);
        setLoading(false);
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
      setLoading(false);
    };
    fetchClients();
  }, [refreshKey]);

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2 px-2 py-2">
          <img src={logo} alt="Logo" className="h-7 w-auto" />
          <span className="font-display text-base font-semibold">Admin</span>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Work</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={view === 'dashboard'}
                  onClick={() => {
                    onSelectClient(null);
                    onViewChange('dashboard');
                  }}
                >
                  <LayoutDashboard />
                  <span>Dashboard</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={view === 'onboardings' && !selectedClient}
                  onClick={() => {
                    onSelectClient(null);
                    onViewChange('onboardings');
                  }}
                >
                  <MessagesSquare />
                  <span>Onboardings</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={view === 'emails'}
                  onClick={() => {
                    onSelectClient(null);
                    onViewChange('emails');
                  }}
                >
                  <Mail />
                  <span>Emails autorizados</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Clientes {clients.length > 0 && `(${clients.length})`}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {loading ? (
                <div className="px-2 py-1 text-xs text-muted-foreground">Cargando…</div>
              ) : clients.length === 0 ? (
                <div className="px-2 py-1 text-xs text-muted-foreground">Sin clientes aún</div>
              ) : (
                clients.map((c) => (
                  <SidebarMenuItem key={c.email}>
                    <SidebarMenuButton
                      isActive={selectedClient === c.email}
                      onClick={() => {
                        onSelectClient(c.email);
                        onViewChange('onboardings');
                      }}
                      title={c.email}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full flex-shrink-0"
                        style={clientDotStyle(c.email)}
                      />
                      <span className="truncate">{c.email}</span>
                      {c.count > 1 && (
                        <span className="ml-auto text-xs text-muted-foreground">{c.count}</span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={onLogout}>
              <LogOut />
              <span>Salir</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};

export { clientHue };
export default AdminSidebar;
