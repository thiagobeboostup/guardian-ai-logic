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
import { Loader2, Send, Download, Trash2, User, Bot, Pencil, Check, X, Bell } from 'lucide-react';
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

interface ClientInfo {
  email: string;
  categoria: string | null;
  nombre_cliente: string | null;
  nombre_empresa: string | null;
}

interface KpisRow {
  modelo: 'A' | 'B' | 'C' | null;
  ticket: number | null;
  ltv: number | null;
  cac_max: number | null;
  conversion_total: number | null;
  cpl_max: number | null;
  ticket_mensualizado: number | null;
  clientes_nuevos_necesarios: number | null;
  leads_necesarios: number | null;
  leads_comprables: number | null;
  gap_leads: number | null;
  cobertura_pct: number | null;
  capacidad_excedida: boolean;
  warnings: string[];
  missing: string[];
  computed_at?: string;
}

interface Props {
  onboarding: OnboardingRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
  onUpdated?: () => void;
}

const OnboardingDetailDialog = ({ onboarding, open, onOpenChange, onDeleted, onUpdated }: Props) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [opportunity, setOpportunity] = useState<OpportunityInfo | null>(null);
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [kpis, setKpis] = useState<KpisRow | null>(null);
  const [computingKpis, setComputingKpis] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [draft, setDraft] = useState<ClientInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [sendingAlerta, setSendingAlerta] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open || !onboarding) {
      setEditing(false);
      return;
    }
    const load = async () => {
      setLoading(true);
      const [msgRes, oppRes, convRes] = await Promise.all([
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
          .from('conversations')
          .select('email, categoria, nombre_cliente, nombre_empresa, kpis')
          .eq('id', onboarding.id)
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
      const c: ClientInfo = {
        email: convRes.data?.email ?? onboarding.email,
        categoria: convRes.data?.categoria ?? onboarding.categoria,
        nombre_cliente: (convRes.data?.nombre_cliente as string | null) ?? null,
        nombre_empresa: (convRes.data?.nombre_empresa as string | null) ?? null,
      };
      setClient(c);
      setDraft(c);
      setKpis((convRes.data?.kpis as unknown as KpisRow | null) ?? null);
      setEditing(false);
      setLoading(false);
    };
    load();
  }, [open, onboarding]);

  if (!onboarding) return null;

  const handleResend = async () => {
    setResending(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-brief', {
        body: {
          email: onboarding.email,
          conversationId: onboarding.id,
          categoria: onboarding.categoria,
        },
      });
      if (error) throw error;
      toast({
        title: 'Brief reenviado',
        description: `Brief: ${data?.brief?.success ? 'OK' : 'FAIL'} · Completo: ${data?.completo?.success ? 'OK' : 'FAIL'}`,
      });
    } catch (err) {
      console.error(err);
      toast({ title: 'Error al reenviar', variant: 'destructive' });
    } finally {
      setResending(false);
    }
  };

  const handleSendAlerta = async () => {
    setSendingAlerta(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-alerta', {
        body: {
          email: client?.email || onboarding.email,
          conversationId: onboarding.id,
        },
      });
      if (error) throw error;
      toast({
        title: data?.success ? 'Alerta enviada' : 'Alerta con error',
        description: data?.success
          ? `→ ${client?.nombre_cliente || data?.payload?.nombrecliente || ''}`.trim()
          : data?.error || 'Revisa logs de send-alerta',
        variant: data?.success ? 'default' : 'destructive',
      });
    } catch (err) {
      console.error(err);
      toast({ title: 'No se pudo enviar la alerta', variant: 'destructive' });
    } finally {
      setSendingAlerta(false);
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

  const handleSaveEdit = async () => {
    if (!draft) return;
    const trimmedEmail = draft.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast({ title: 'Email inválido', variant: 'destructive' });
      return;
    }
    setSavingEdit(true);
    try {
      const { error } = await supabase
        .from('conversations')
        .update({
          email: trimmedEmail,
          categoria: draft.categoria || null,
          nombre_cliente: draft.nombre_cliente?.trim() || null,
          nombre_empresa: draft.nombre_empresa?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', onboarding.id);
      if (error) throw error;
      const next: ClientInfo = {
        email: trimmedEmail,
        categoria: draft.categoria || null,
        nombre_cliente: draft.nombre_cliente?.trim() || null,
        nombre_empresa: draft.nombre_empresa?.trim() || null,
      };
      setClient(next);
      setDraft(next);
      setEditing(false);
      toast({ title: 'Datos del cliente actualizados' });
      onUpdated?.();
    } catch (err) {
      console.error(err);
      toast({
        title: 'No se pudo guardar',
        description: 'Revisa permisos / conexión',
        variant: 'destructive',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleComputeKpis = async () => {
    setComputingKpis(true);
    try {
      const { data, error } = await supabase.functions.invoke('compute-kpis', {
        body: { conversationId: onboarding.id },
      });
      if (error) throw error;
      if (data?.ok && data?.kpis) {
        setKpis(data.kpis as KpisRow);
        toast({ title: 'KPIs recalculados' });
      } else {
        toast({ title: 'compute-kpis falló', variant: 'destructive' });
      }
    } catch (err) {
      console.error(err);
      toast({ title: 'Error al calcular KPIs', variant: 'destructive' });
    } finally {
      setComputingKpis(false);
    }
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
              {client?.nombre_empresa || client?.email || onboarding.email}
              {(client?.categoria || onboarding.categoria) && (
                <Badge variant="secondary">{client?.categoria || onboarding.categoria}</Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              Iniciado: {new Date(onboarding.created_at).toLocaleString('es-ES')} · Última
              actividad: {new Date(onboarding.updated_at).toLocaleString('es-ES')}
            </DialogDescription>
          </DialogHeader>

          {/* Editable client info */}
          {client && (
            <div className="bg-secondary/40 rounded-xl border border-border/50 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Datos del cliente
                </span>
                {editing ? (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => { setDraft(client); setEditing(false); }} disabled={savingEdit}>
                      <X className="w-4 h-4" />
                    </Button>
                    <Button size="sm" onClick={handleSaveEdit} disabled={savingEdit}>
                      {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
                      Guardar
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                    <Pencil className="w-3.5 h-3.5 mr-1" /> Editar
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <Field
                  label="Email"
                  value={editing ? draft?.email || '' : client.email}
                  editing={editing}
                  onChange={(v) => setDraft((d) => d && { ...d, email: v })}
                  type="email"
                />
                <Field
                  label="Categoría"
                  value={editing ? draft?.categoria || '' : client.categoria || '—'}
                  editing={editing}
                  onChange={(v) => setDraft((d) => d && { ...d, categoria: v })}
                />
                <Field
                  label="Nombre cliente"
                  value={editing ? draft?.nombre_cliente || '' : client.nombre_cliente || <em className="text-muted-foreground">(auto)</em>}
                  editing={editing}
                  onChange={(v) => setDraft((d) => d && { ...d, nombre_cliente: v })}
                  placeholder="Nombre persona (deja vacío para auto)"
                />
                <Field
                  label="Empresa / Marca"
                  value={editing ? draft?.nombre_empresa || '' : client.nombre_empresa || <em className="text-muted-foreground">(auto)</em>}
                  editing={editing}
                  onChange={(v) => setDraft((d) => d && { ...d, nombre_empresa: v })}
                  placeholder="Empresa (deja vacío para auto)"
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-2 border-b border-border/50 pb-3">
            <Button size="sm" onClick={handleResend} disabled={resending}>
              {resending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Send className="w-4 h-4 mr-2" />
              )}
              Reenviar al webhook
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleSendAlerta}
              disabled={sendingAlerta}
              className="border-amber-500/40 text-amber-600 hover:text-amber-700 hover:bg-amber-500/10 dark:text-amber-400 dark:hover:text-amber-300"
            >
              {sendingAlerta ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Bell className="w-4 h-4 mr-2" />
              )}
              Enviar alerta
            </Button>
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

          {/* KPIs panel — Negocio Local + Servicios B2C + Marca Personal */}
          {client?.categoria && /negocio\s*local|^d\)|servicios\s*b2c|^b\)|marca\s*personal|infoproductor|^a\)/i.test(client.categoria) && (
            <KpisPanel
              kpis={kpis}
              onRecompute={handleComputeKpis}
              computing={computingKpis}
            />
          )}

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

interface FieldProps {
  label: string;
  value: React.ReactNode;
  editing: boolean;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}

const Field = ({ label, value, editing, onChange, placeholder, type = 'text' }: FieldProps) => (
  <label className="flex flex-col gap-1">
    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      {label}
    </span>
    {editing ? (
      <input
        type={type}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="bg-background border border-border rounded-md px-2 py-1.5 text-sm focus:outline-none focus:border-primary/50"
      />
    ) : (
      <span className="text-sm text-foreground">{value}</span>
    )}
  </label>
);

const fmtEuro = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
const fmtPct = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${(n * 100).toFixed(1)}%`;
const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Math.round(n).toLocaleString('es-ES'));

const KpisPanel = ({
  kpis,
  onRecompute,
  computing,
}: {
  kpis: KpisRow | null;
  onRecompute: () => void;
  computing: boolean;
}) => {
  const hasData = kpis && (kpis.ltv !== null || kpis.leads_necesarios !== null);
  return (
    <div className="bg-secondary/40 rounded-xl border border-border/50 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground/90">
            KPIs (Negocio Local)
          </h3>
          {kpis?.computed_at && (
            <p className="text-[10px] text-muted-foreground mt-0.5">
              Calculado: {new Date(kpis.computed_at).toLocaleString('es-ES')}
            </p>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={onRecompute} disabled={computing}>
          {computing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Recalcular'}
        </Button>
      </div>

      {!hasData ? (
        <p className="text-xs text-muted-foreground py-2">
          Sin KPIs todavía. Click en <strong>Recalcular</strong> para procesar el onboarding (necesita modelo de cobro, precio, permanencia, ratios de embudo y facturación).
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            <KpiCell label="Modelo de cobro" value={kpis!.modelo ? `Tipo ${kpis!.modelo}` : '—'} />
            <KpiCell label="Ticket" value={fmtEuro(kpis!.ticket)} />
            <KpiCell label="Ticket mensualizado" value={fmtEuro(kpis!.ticket_mensualizado)} />
            <KpiCell label="LTV" value={fmtEuro(kpis!.ltv)} highlight />
            <KpiCell label="CAC máximo" value={fmtEuro(kpis!.cac_max)} />
            <KpiCell label="CPL máximo" value={fmtEuro(kpis!.cpl_max)} />
            <KpiCell label="Conversión total" value={fmtPct(kpis!.conversion_total)} />
            <KpiCell label="Clientes nuevos / mes" value={fmtNum(kpis!.clientes_nuevos_necesarios)} />
            <KpiCell label="Leads necesarios / mes" value={fmtNum(kpis!.leads_necesarios)} highlight />
            <KpiCell label="Leads comprables" value={fmtNum(kpis!.leads_comprables)} />
            <KpiCell
              label="Gap"
              value={kpis!.gap_leads === null ? '—' : kpis!.gap_leads <= 0 ? 'Cubierto ✓' : `${fmtNum(kpis!.gap_leads)} leads faltan`}
              tone={kpis!.gap_leads !== null && kpis!.gap_leads > 0 ? 'warn' : 'ok'}
            />
            <KpiCell
              label="Cobertura presupuesto"
              value={kpis!.cobertura_pct === null ? '—' : `${kpis!.cobertura_pct.toFixed(0)}%`}
              tone={kpis!.cobertura_pct !== null && kpis!.cobertura_pct < 80 ? 'warn' : 'ok'}
            />
          </div>

          {(kpis!.warnings?.length > 0 || kpis!.missing?.length > 0) && (
            <div className="mt-3 space-y-1">
              {kpis!.missing?.length > 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  Datos faltantes: {kpis!.missing.join(', ')}
                </p>
              )}
              {kpis!.warnings?.map((w, i) => (
                <p key={i} className="text-[11px] text-amber-600 dark:text-amber-400">
                  ⚠ {w}
                </p>
              ))}
              {kpis!.capacidad_excedida && (
                <p className="text-[11px] text-destructive">
                  ⚠ Capacidad máxima por debajo de clientes necesarios — revisar objetivo o ampliar capacidad.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const KpiCell = ({
  label,
  value,
  highlight,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
  tone?: 'ok' | 'warn';
}) => (
  <div
    className={`rounded-lg px-3 py-2 border ${
      tone === 'warn'
        ? 'bg-amber-500/10 border-amber-500/30'
        : tone === 'ok'
          ? 'bg-emerald-500/10 border-emerald-500/30'
          : highlight
            ? 'bg-primary/10 border-primary/30'
            : 'bg-background/70 border-border/50'
    }`}
  >
    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
    <p className={`text-sm font-medium ${highlight ? 'text-primary' : 'text-foreground'}`}>{value}</p>
  </div>
);

export default OnboardingDetailDialog;
