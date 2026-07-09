// Onboarding alternativo en formato formulario wizard (no chat).
// Convive con el chat conversacional de "/" — esta versión vive en /form.
// Misma infraestructura por detrás: guarda en conversations y dispara
// send-brief, así el panel de admin y el webhook n8n funcionan igual.

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import logo from '@/assets/logo.png';
import { ArrowLeft, ArrowRight, Check, CloudUpload, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';

// ─── Tipos ────────────────────────────────────────────────────────────────

type StepKey = 'email' | 'tipo' | 'otros' | 'negocio' | 'cliente' | 'servicios' | 'proceso' | 'cierre' | 'gracias';

interface Servicio {
  nombre: string;
  definicion: string;
  precio: string;
  ofertaIrresistible: string;
  inversionMes: string;
  leadsMes: string;
  clientesMes: string;
}

interface Paso { nombre: string; descripcion: string; }
interface CanalRank { canal: string; checked: boolean; posicion: number; }

const CANALES_BASE = [
  'Recomendación / boca a boca',
  'Google (búsqueda orgánica)',
  'Redes sociales (orgánico)',
  'Meta Ads (Facebook / Instagram)',
  'Google Ads',
  'Otro',
];

const STEP_NAMES: Record<StepKey, string> = {
  email: 'Empecemos', tipo: 'Tipo de negocio', otros: 'Tus datos', negocio: 'Tu negocio',
  cliente: 'Cliente ideal', servicios: 'Servicios', proceso: 'Proceso de venta',
  cierre: 'Presupuesto', gracias: 'Completado',
};

const FLOW_SERVICIOS: StepKey[] = ['email', 'tipo', 'negocio', 'cliente', 'servicios', 'proceso', 'cierre', 'gracias'];
const FLOW_OTROS: StepKey[] = ['email', 'tipo', 'otros', 'gracias'];

const DRAFT_KEY = 'bbu-form-onboarding-draft-v1';

// ─── Componente ───────────────────────────────────────────────────────────

const FormOnboarding = () => {
  const [tipoNegocio, setTipoNegocio] = useState('');
  const [servicioLugar, setServicioLugar] = useState('');
  const [servicioMercado, setServicioMercado] = useState('');
  const [emailStart, setEmailStart] = useState('');
  const [otros, setOtros] = useState({ nombre: '', tel: '', empresa: '' });
  const [negocio, setNegocio] = useState({
    empresaNombre: '', web: '', rrss: '',
    anios: '', equipo: '', sedes: '', localizacion: '', deptos: '',
    actividad: '', cobertura: '', diferenciador: '',
  });
  const [cliente, setCliente] = useState({ genero: '', edad: '', problema: '', momento: '', objeciones: '', no: '' });
  const [globales, setGlobales] = useState({ inversion: '', leads: '', clientes: '' });
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [canales, setCanales] = useState<CanalRank[]>(CANALES_BASE.map((c) => ({ canal: c, checked: false, posicion: 0 })));
  const [canalOtro, setCanalOtro] = useState('');
  const [tiempoDecision, setTiempoDecision] = useState('');
  const [pasos, setPasos] = useState<Paso[]>([
    { nombre: 'Nuevo Lead', descripcion: 'Una nueva persona está interesada en nuestro producto/servicio' },
  ]);
  const [presupuesto, setPresupuesto] = useState('');

  const [idx, setIdx] = useState(0);
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [draftRestored, setDraftRestored] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const flow = tipoNegocio === 'Servicios' || tipoNegocio === '' ? FLOW_SERVICIOS : FLOW_OTROS;
  const step = flow[idx];
  const totalSteps = flow.length - 1;
  const progressPct = step === 'gracias' ? 100 : Math.round((idx / totalSteps) * 100);

  const categoria = useMemo(() => {
    if (tipoNegocio === 'Infoproductor/Marca Personal') return 'A) Marca Personal / Infoproductor';
    if (tipoNegocio === 'Ecommerce') return 'E) Ecommerce';
    if (tipoNegocio === 'Servicios') {
      if (servicioLugar === 'Negocio Local') return 'D) Negocio Local';
      if (servicioMercado === 'B2B') return 'C) B2B';
      if (servicioMercado === 'B2C') return 'B) Servicios B2C';
      if (servicioMercado === 'Ambos') return 'C) B2B';
    }
    return '';
  }, [tipoNegocio, servicioLugar, servicioMercado]);

  // ── Autosave a localStorage (debounced) ──
  useEffect(() => {
    // Restaurar borrador al montar
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.emailStart) setEmailStart(d.emailStart);
        if (d.tipoNegocio) setTipoNegocio(d.tipoNegocio);
        if (d.servicioLugar) setServicioLugar(d.servicioLugar);
        if (d.servicioMercado) setServicioMercado(d.servicioMercado);
        if (d.otros) setOtros(d.otros);
        if (d.negocio) setNegocio(d.negocio);
        if (d.cliente) setCliente(d.cliente);
        if (d.globales) setGlobales(d.globales);
        if (d.servicios) setServicios(d.servicios);
        if (d.canales) setCanales(d.canales);
        if (d.canalOtro) setCanalOtro(d.canalOtro);
        if (d.tiempoDecision) setTiempoDecision(d.tiempoDecision);
        if (d.pasos) setPasos(d.pasos);
        if (d.presupuesto) setPresupuesto(d.presupuesto);
        if (typeof d.idx === 'number') setIdx(d.idx);
        setDraftRestored(true);
        setTimeout(() => setDraftRestored(false), 3500);
      }
    } catch { /* borrador corrupto: ignorar */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (step === 'gracias') { localStorage.removeItem(DRAFT_KEY); return; }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          emailStart, tipoNegocio, servicioLugar, servicioMercado, otros, negocio, cliente,
          globales, servicios, canales, canalOtro, tiempoDecision, pasos, presupuesto, idx,
        }));
        setSavedAt(Date.now());
      } catch { /* storage lleno: ignorar */ }
    }, 600);
    return () => clearTimeout(t);
  }, [emailStart, tipoNegocio, servicioLugar, servicioMercado, otros, negocio, cliente, globales, servicios, canales, canalOtro, tiempoDecision, pasos, presupuesto, idx, step]);

  // ── Validación ──
  const validateStep = (): boolean => {
    const bad: Record<string, boolean> = {};
    if (step === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStart)) bad.emailStart = true;
    }
    if (step === 'tipo') {
      if (!tipoNegocio) bad.tipoNegocio = true;
      if (tipoNegocio === 'Servicios' && !servicioLugar) bad.servicioLugar = true;
      if (servicioLugar === 'Fuera del local' && !servicioMercado) bad.servicioMercado = true;
    }
    if (step === 'otros') {
      if (!otros.nombre.trim()) bad.otrosNombre = true;
      if (!otros.tel.trim()) bad.otrosTel = true;
    }
    if (step === 'negocio') {
      if (!negocio.empresaNombre.trim()) bad.empresaNombre = true;
      if (!negocio.anios.trim()) bad.anios = true;
      if (!negocio.equipo.trim()) bad.equipo = true;
      if (!negocio.localizacion.trim()) bad.localizacion = true;
      if (!negocio.actividad.trim()) bad.actividad = true;
      if (!negocio.cobertura.trim()) bad.cobertura = true;
      if (!negocio.diferenciador.trim()) bad.diferenciador = true;
    }
    if (step === 'cliente') {
      if (!cliente.genero) bad.genero = true;
      if (!cliente.edad.trim()) bad.edad = true;
      if (!cliente.problema.trim()) bad.problema = true;
      if (!cliente.objeciones.trim()) bad.objeciones = true;
      if (!cliente.no.trim()) bad.no = true;
    }
    if (step === 'servicios') {
      if (servicios.length === 0) bad.servicios = true;
      servicios.forEach((s, i) => {
        if (!s.nombre.trim()) bad[`svc_${i}_nombre`] = true;
        if (!s.definicion.trim()) bad[`svc_${i}_definicion`] = true;
        if (!s.precio.trim()) bad[`svc_${i}_precio`] = true;
        if (!s.ofertaIrresistible.trim()) bad[`svc_${i}_oferta`] = true;
      });
    }
    if (step === 'proceso') {
      if (!canales.some((c) => c.checked)) bad.canales = true;
      if (!tiempoDecision) bad.tiempoDecision = true;
      if (pasos.length < 2) bad.pasos = true;
      pasos.forEach((p, i) => {
        if (!p.nombre.trim()) bad[`paso_${i}_nombre`] = true;
        if (!p.descripcion.trim()) bad[`paso_${i}_desc`] = true;
      });
    }
    if (step === 'cierre') {
      if (!presupuesto.trim() || isNaN(Number(presupuesto)) || Number(presupuesto) < 0) bad.presupuesto = true;
    }
    setErrors(bad);
    if (Object.keys(bad).length > 0 && cardRef.current) {
      cardRef.current.querySelector('.border-destructive')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return Object.keys(bad).length === 0;
  };

  const next = () => {
    if (!validateStep()) return;
    setDirection('fwd');
    setErrors({});
    setIdx((i) => Math.min(i + 1, flow.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const back = () => {
    setDirection('back');
    setErrors({});
    setIdx((i) => Math.max(0, i - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Enter avanza (salvo en textarea)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA') return;
      if (step === 'gracias' || submitting) return;
      if (step === 'cierre' || step === 'otros') return; // submit explícito
      e.preventDefault();
      next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, idx, emailStart, tipoNegocio, servicioLugar, servicioMercado, negocio, cliente, servicios, canales, tiempoDecision, pasos, presupuesto, submitting]);

  // Auto-advance del router cuando la selección está completa
  const autoAdvance = (delay = 350) => setTimeout(() => { setDirection('fwd'); setErrors({}); setIdx((i) => Math.min(i + 1, flow.length - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }, delay);

  // ── Envío ──
  const collect = () => ({
    estructura: 'formulario',
    tipoNegocio, servicioLugar, servicioMercado,
    ...(tipoNegocio !== 'Servicios'
      ? { contacto: otros }
      : {
          negocio, cliente_ideal: cliente, datos_globales: globales, servicios,
          canales: canales.filter((c) => c.checked)
            .map((c) => ({ canal: c.canal === 'Otro' ? `Otro: ${canalOtro}` : c.canal, posicion: c.posicion }))
            .sort((a, b) => a.posicion - b.posicion),
          tiempoDecision,
          procesoVenta: pasos.map((p, i) => ({ paso: i + 1, ...p })),
          presupuesto,
        }),
  });

  // Resumen legible para que el informe de n8n (Claude) tenga contenido
  // bien estructurado en vez de un JSON crudo.
  const buildReadableSummary = (): string => {
    if (tipoNegocio !== 'Servicios') {
      return [
        'ONBOARDING POR FORMULARIO — DATOS DE CONTACTO',
        `Tipo de negocio: ${tipoNegocio}`,
        `Nombre: ${otros.nombre}`,
        `Email: ${emailStart}`,
        `Teléfono: ${otros.tel}`,
        `Negocio: ${otros.empresa || 'N/A'}`,
        '',
        'Este tipo de negocio recibe su cuestionario específico por separado.',
      ].join('\n');
    }
    const canalesTxt = canales
      .filter((c) => c.checked)
      .sort((a, b) => a.posicion - b.posicion)
      .map((c) => `${c.posicion}º ${c.canal === 'Otro' ? `Otro: ${canalOtro}` : c.canal}`)
      .join(' · ');
    const serviciosTxt = servicios
      .map((s, i) => [
        `--- Servicio #${i + 1}: ${s.nombre} ---`,
        `Qué resuelve: ${s.definicion}`,
        `Precio/ticket: ${s.precio}`,
        `Oferta irresistible: ${s.ofertaIrresistible}`,
        s.inversionMes && `Inversión/mes: ${s.inversionMes} €`,
        s.leadsMes && `Leads/mes: ${s.leadsMes}`,
        s.clientesMes && `Clientes/mes: ${s.clientesMes}`,
      ].filter(Boolean).join('\n'))
      .join('\n\n');
    const pasosTxt = pasos.map((p, i) => `Paso ${i + 1} · ${p.nombre}: ${p.descripcion}`).join('\n');
    return [
      'ONBOARDING POR FORMULARIO',
      `Tipo: ${tipoNegocio} — ${servicioLugar}${servicioMercado ? ` — ${servicioMercado}` : ''}`,
      '',
      '=== BLOQUE 1 · TU NEGOCIO ===',
      `Empresa: ${negocio.empresaNombre}`,
      `Email: ${emailStart}`,
      `Web: ${negocio.web || 'N/A'}`,
      `Redes sociales: ${negocio.rrss || 'N/A'}`,
      `Años ofreciendo el servicio: ${negocio.anios} · Equipo: ${negocio.equipo} personas · Sedes: ${negocio.sedes || 'N/A'}`,
      `Localización: ${negocio.localizacion}`,
      `Departamentos: ${negocio.deptos || 'N/A'}`,
      `Actividad: ${negocio.actividad}`,
      `Cobertura de servicio: ${negocio.cobertura}`,
      `Diferenciador: ${negocio.diferenciador}`,
      '',
      '=== BLOQUE 2 · CLIENTE IDEAL ===',
      `Género: ${cliente.genero} · Edad: ${cliente.edad}`,
      `Problema/necesidad: ${cliente.problema}`,
      `Momento en que buscan: ${cliente.momento || 'N/A'}`,
      `Objeciones habituales: ${cliente.objeciones}`,
      `Clientes que NO quiere: ${cliente.no}`,
      '',
      '=== BLOQUE 3 · SERVICIOS ===',
      `Datos globales — Inversión ads: ${globales.inversion || 'N/A'} €/mes · Leads: ${globales.leads || 'N/A'}/mes · Clientes: ${globales.clientes || 'N/A'}/mes`,
      '',
      serviciosTxt,
      '',
      '=== BLOQUE 4 · PROCESO DE VENTA ===',
      `Canales (ordenados): ${canalesTxt}`,
      `Tiempo de decisión de compra: ${tiempoDecision}`,
      'Proceso paso a paso:',
      pasosTxt,
      '',
      '=== BLOQUE 5 · PRESUPUESTO ===',
      `Presupuesto publicidad online: ${presupuesto}`,
    ].join('\n');
  };

  const handleSubmit = async () => {
    if (!validateStep()) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = collect();
      const email = emailStart.trim().toLowerCase();
      const empresa = tipoNegocio === 'Servicios' ? negocio.empresaNombre : otros.empresa;

      const empresaSlug = empresa
        ? empresa.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
        : null;

      // Insert con columnas garantizadas. La empresa va en extracted_data para
      // no perderla si la columna nombre_empresa no existe en la DB.
      // Servicios = onboarding completo (brief). Infoproductor/Ecommerce (rama
      // OTROS) sólo capturan contacto → es un lead básico a derivar, no un
      // onboarding completo: no dispara el brief ni se marca como completado.
      const esCompleto = tipoNegocio === 'Servicios';

      const { data: conv, error: convErr } = await supabase
        .from('conversations')
        .insert({
          email, categoria,
          extracted_data: {
            campos_extraidos: payload,
            nombre_empresa: empresaSlug,
            onboarding_completado: esCompleto,
            tipo_captura: esCompleto ? 'onboarding_completo' : 'lead_basico',
            origen: 'formulario',
          },
        })
        .select('id')
        .single();
      if (convErr || !conv) throw convErr || new Error('No se pudo crear la conversación');

      // ponytail: nombre_empresa best-effort; si la columna no existe se ignora
      if (empresaSlug) {
        await supabase.from('conversations').update({ nombre_empresa: empresaSlug }).eq('id', conv.id);
      }

      await supabase.from('messages').insert([
        { conversation_id: conv.id, role: 'user', content: buildReadableSummary() },
        {
          conversation_id: conv.id,
          role: 'assistant',
          content: esCompleto
            ? 'Onboarding completado vía formulario. onboarding_completado: true'
            : 'Lead básico capturado vía formulario (Infoproductor/Ecommerce). Pendiente enviar cuestionario específico.',
        },
      ]);

      // Servicios → brief completo. OTROS → alerta al equipo para derivar el lead.
      await supabase.functions.invoke(esCompleto ? 'send-brief' : 'send-alerta', {
        body: { email, conversationId: conv.id, categoria },
      });

      localStorage.removeItem(DRAFT_KEY);
      setDirection('fwd');
      setIdx(flow.indexOf('gracias'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setSubmitError('No se pudo enviar. Inténtalo de nuevo en unos segundos.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls = (bad?: boolean) =>
    `w-full bg-background border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/60 outline-none transition-all duration-200 text-sm focus:border-primary/70 focus:ring-4 focus:ring-primary/10 hover:border-border/80 ${
      bad ? 'border-destructive ring-4 ring-destructive/10' : 'border-border'
    }`;

  const rebuildRanks = (list: CanalRank[]): CanalRank[] => {
    const checkedCount = list.filter((c) => c.checked).length;
    let nextPos = 1;
    return list.map((c) => {
      if (!c.checked) return { ...c, posicion: 0 };
      const pos = c.posicion >= 1 && c.posicion <= checkedCount ? c.posicion : nextPos;
      nextPos = pos + 1;
      return { ...c, posicion: pos };
    });
  };

  const anim = direction === 'fwd'
    ? 'animate-in fade-in slide-in-from-right-8 duration-500 ease-out'
    : 'animate-in fade-in slide-in-from-left-8 duration-500 ease-out';

  // ─── Render ───
  // Pantalla de login (email) — limpia, sin barra de progreso, como el chat original.
  if (step === 'email') {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="flex items-center justify-center border-b border-border/50 py-6">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="h-8 w-auto" />
            <h1 className="font-display text-2xl font-semibold tracking-wide">
              <span className="text-foreground">ON</span>
              <span className="text-primary">BOARDING</span>
            </h1>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center p-6">
          <form
            onSubmit={(e) => { e.preventDefault(); next(); }}
            className="w-full max-w-sm space-y-4"
          >
            <div className="mb-6 text-center">
              <img src={logo} alt="Logo" className="mx-auto mb-4 h-16 w-auto" />
              <h2 className="mb-2 text-xl font-medium text-foreground">Bienvenido</h2>
              <p className="text-sm text-muted-foreground">Ingresa tu email para comenzar</p>
            </div>
            <div className="space-y-2">
              <input
                autoFocus
                type="email"
                value={emailStart}
                onChange={(e) => setEmailStart(e.target.value)}
                placeholder="tu@email.com"
                className={`w-full rounded-xl border bg-secondary/80 px-4 py-3 text-foreground placeholder:text-muted-foreground transition-all duration-200 focus:bg-secondary focus:outline-none focus:border-primary/50 ${errors.emailStart ? 'border-destructive' : 'border-border'}`}
              />
              {errors.emailStart && <p className="px-1 text-sm text-destructive">Introduce un email válido</p>}
            </div>
            <button
              type="submit"
              disabled={!emailStart.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-medium text-primary-foreground transition-all duration-200 hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted"
            >
              Continuar
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background bg-[radial-gradient(1100px_600px_at_85%_-10%,hsl(var(--primary)/0.08),transparent_60%),radial-gradient(800px_500px_at_-10%_110%,hsl(var(--primary)/0.05),transparent_55%)]">
      <div className="mx-auto max-w-3xl px-5 py-8 pb-24">
        {/* Header */}
        <div className="mb-7 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="h-10 w-auto" />
            <div>
              <h1 className="font-display text-lg font-semibold tracking-tight">Onboarding</h1>
              <p className="text-xs text-muted-foreground">Cuéntanos cómo es tu negocio para diseñar tu estrategia</p>
            </div>
          </div>
          {/* Indicador de autosave */}
          <div className="flex h-6 items-center text-[11px] text-muted-foreground/70 transition-opacity duration-500" style={{ opacity: savedAt && Date.now() - savedAt < 2500 ? 1 : 0 }}>
            <CloudUpload className="mr-1 h-3 w-3" /> Guardado
          </div>
        </div>

        {/* Aviso de borrador restaurado */}
        {draftRestored && (
          <div className="mb-4 animate-in fade-in slide-in-from-top-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-primary duration-500">
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
            Hemos recuperado tu borrador. Continúa donde lo dejaste.
          </div>
        )}

        {/* Progreso */}
        <div className="mb-8">
          <div className="relative h-2 overflow-hidden rounded-full border border-border/60 bg-secondary/60">
            <div
              className="relative h-full rounded-full bg-gradient-to-r from-primary via-primary to-primary/70 transition-all duration-700 ease-out"
              style={{ width: `${Math.max(progressPct, 3)}%` }}
            >
              <div className="absolute inset-0 animate-pulse bg-white/20" style={{ animationDuration: '2.5s' }} />
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-foreground/80">{STEP_NAMES[step]}</span>
            {step !== 'gracias' && (
              <span className="tabular-nums text-muted-foreground">
                Paso {idx + 1} <span className="text-muted-foreground/50">/ {totalSteps}</span>
              </span>
            )}
          </div>
          {/* Mini-stepper visual */}
          {step !== 'gracias' && (
            <div className="mt-3 flex gap-1.5">
              {flow.slice(0, -1).map((s, i) => (
                <div
                  key={s}
                  className={`h-1 flex-1 rounded-full transition-all duration-500 ${
                    i < idx ? 'bg-primary' : i === idx ? 'bg-primary/50' : 'bg-border/60'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Card con animación por step */}
        <div key={step} ref={cardRef} className={anim}>

          {step === 'tipo' && (
            <Card eyebrow="Para empezar" title="¿Qué tipo de negocio tienes?" sub="Esto nos ayuda a hacerte las preguntas correctas.">
              <div className="space-y-3">
                {[
                  { v: 'Infoproductor/Marca Personal', t: 'Infoproductor / Marca Personal', d: 'Vendes cursos, mentorías, formaciones o tu conocimiento.' },
                  { v: 'Ecommerce', t: 'Ecommerce', d: 'Vendes productos físicos o digitales a través de una tienda online.' },
                  { v: 'Servicios', t: 'Servicios', d: 'Ofreces un servicio profesional a tus clientes.' },
                ].map((o, i) => (
                  <Choice key={o.v} title={o.t} desc={o.d} selected={tipoNegocio === o.v} delay={i * 70}
                    onClick={() => {
                      setTipoNegocio(o.v);
                      if (o.v !== 'Servicios') { setServicioLugar(''); setServicioMercado(''); autoAdvance(); }
                    }} />
                ))}
              </div>
              {errors.tipoNegocio && <ErrMsg msg="Selecciona un tipo de negocio." />}

              {tipoNegocio === 'Servicios' && (
                <SubBlock label="El servicio que ofreces, ¿dónde lo prestas?">
                  <div className="space-y-3">
                    <Choice title="En mi local" desc="El cliente viene a tu sitio (Negocio Local)." selected={servicioLugar === 'Negocio Local'}
                      onClick={() => { setServicioLugar('Negocio Local'); setServicioMercado(''); autoAdvance(); }} />
                    <Choice title="Fuera de mi local" desc="Prestas el servicio en casa del cliente, online o en sus instalaciones." selected={servicioLugar === 'Fuera del local'}
                      onClick={() => setServicioLugar('Fuera del local')} />
                  </div>
                  {errors.servicioLugar && <ErrMsg msg="Indica dónde prestas el servicio." />}

                  {servicioLugar === 'Fuera del local' && (
                    <SubBlock label="¿A quién le prestas el servicio?">
                      <div className="space-y-3">
                        <Choice title="B2B" desc="A otras empresas." selected={servicioMercado === 'B2B'} onClick={() => { setServicioMercado('B2B'); autoAdvance(); }} />
                        <Choice title="B2C" desc="A particulares / consumidor final." selected={servicioMercado === 'B2C'} onClick={() => { setServicioMercado('B2C'); autoAdvance(); }} />
                        <Choice title="Ambos" desc="A empresas y a particulares." selected={servicioMercado === 'Ambos'} onClick={() => { setServicioMercado('Ambos'); autoAdvance(); }} />
                      </div>
                      {errors.servicioMercado && <ErrMsg msg="Indica a quién prestas el servicio." />}
                    </SubBlock>
                  )}
                </SubBlock>
              )}
              <Nav onNext={next} />
            </Card>
          )}

          {step === 'otros' && (
            <Card eyebrow="Casi listo" title="Tenemos un onboarding específico para ti" sub="Por el tipo de negocio que has indicado, el equipo te enviará el cuestionario adecuado. Déjanos tus datos:">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Nombre y apellidos" required bad={errors.otrosNombre}>
                  <input autoFocus className={inputCls(errors.otrosNombre)} value={otros.nombre} onChange={(e) => setOtros({ ...otros, nombre: e.target.value })} />
                </Field>
                <Field label="Teléfono" required bad={errors.otrosTel}>
                  <input type="tel" className={inputCls(errors.otrosTel)} value={otros.tel} onChange={(e) => setOtros({ ...otros, tel: e.target.value })} />
                </Field>
                <Field label="Nombre del negocio">
                  <input className={inputCls()} value={otros.empresa} onChange={(e) => setOtros({ ...otros, empresa: e.target.value })} />
                </Field>
              </div>
              <Nav onBack={back} onNext={handleSubmit} nextLabel={submitting ? 'Enviando…' : 'Enviar'} loading={submitting} />
              {submitError && <ErrMsg msg={submitError} />}
            </Card>
          )}

          {step === 'negocio' && (
            <Card eyebrow="Bloque 1 de 5" title="Tu negocio" sub="Lo básico para conocernos.">
              <Field label="Nombre de la empresa" required bad={errors.empresaNombre}>
                <input autoFocus className={inputCls(errors.empresaNombre)} value={negocio.empresaNombre} onChange={(e) => setNegocio({ ...negocio, empresaNombre: e.target.value })} />
              </Field>
              <Field label="Página web" hint="Si no tienes, déjalo vacío">
                <input type="url" placeholder="https://" className={inputCls()} value={negocio.web} onChange={(e) => setNegocio({ ...negocio, web: e.target.value })} />
              </Field>
              <Field label="Redes sociales" hint="Pega los enlaces o @usuarios">
                <textarea className={inputCls()} rows={2} placeholder="Instagram, TikTok, LinkedIn, Facebook..." value={negocio.rrss} onChange={(e) => setNegocio({ ...negocio, rrss: e.target.value })} />
              </Field>
              <Hint>Lo dividimos en datos concretos para que no se te escape nada. Cuanto mejor te conozcamos, mejor afinamos la estrategia.</Hint>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Field label="Años ofreciendo este servicio" required bad={errors.anios}>
                  <input type="number" min={0} className={inputCls(errors.anios)} value={negocio.anios} onChange={(e) => setNegocio({ ...negocio, anios: e.target.value })} />
                </Field>
                <Field label="Nº personas en el equipo" required bad={errors.equipo}>
                  <input type="number" min={1} className={inputCls(errors.equipo)} value={negocio.equipo} onChange={(e) => setNegocio({ ...negocio, equipo: e.target.value })} />
                </Field>
                <Field label="Nº de sedes / locales">
                  <input type="number" min={0} className={inputCls()} value={negocio.sedes} onChange={(e) => setNegocio({ ...negocio, sedes: e.target.value })} />
                </Field>
              </div>
              <Field label="Localización(es)" required bad={errors.localizacion}>
                <input placeholder="Ciudad(es) o zona donde estáis" className={inputCls(errors.localizacion)} value={negocio.localizacion} onChange={(e) => setNegocio({ ...negocio, localizacion: e.target.value })} />
              </Field>
              <Field label="Departamentos y nº de personas en cada uno" hint="Opcional">
                <textarea className={inputCls()} rows={2} placeholder="Ej.: Comercial (3), Marketing (1), Operaciones (5)" value={negocio.deptos} onChange={(e) => setNegocio({ ...negocio, deptos: e.target.value })} />
              </Field>
              <Field label="En 2-3 frases, ¿a qué os dedicáis?" required bad={errors.actividad}>
                <textarea className={inputCls(errors.actividad)} rows={3} placeholder="Explícanos tu actividad como si se lo contaras a alguien que no os conoce." value={negocio.actividad} onChange={(e) => setNegocio({ ...negocio, actividad: e.target.value })} />
              </Field>
              <Field label="¿Dónde dais servicio?" required bad={errors.cobertura} hint="Área geográfica real donde podéis atender: barrio, ciudad, provincia, toda España, online sin límite…">
                <input placeholder="Ej.: Madrid capital + 30 km / Toda España / Online internacional" className={inputCls(errors.cobertura)} value={negocio.cobertura} onChange={(e) => setNegocio({ ...negocio, cobertura: e.target.value })} />
              </Field>
              <Field label="¿Cuál es tu factor diferenciador frente a la competencia?" required bad={errors.diferenciador} hint="¿Por qué un cliente debería elegirte a ti y no al de al lado? Experiencia, garantía, rapidez, especialización, trato, resultados…">
                <textarea className={inputCls(errors.diferenciador)} rows={3} value={negocio.diferenciador} onChange={(e) => setNegocio({ ...negocio, diferenciador: e.target.value })} />
              </Field>
              <Nav onBack={back} onNext={next} />
            </Card>
          )}

          {step === 'cliente' && (
            <Card eyebrow="Bloque 2 de 5" title="Tu cliente ideal" sub="A quién queremos atraer (y a quién no).">
              <Hint>Te lo pedimos por partes para construir un perfil preciso. Piensa en tu <b>mejor</b> tipo de cliente, no en "cualquiera que pague".</Hint>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Género" required bad={errors.genero}>
                  <select className={inputCls(errors.genero)} value={cliente.genero} onChange={(e) => setCliente({ ...cliente, genero: e.target.value })}>
                    <option value="">Selecciona…</option>
                    <option>Mayoritariamente hombres</option>
                    <option>Mayoritariamente mujeres</option>
                  </select>
                </Field>
                <Field label="Rango de edad" required bad={errors.edad}>
                  <input placeholder="Ej.: 35-55 años" className={inputCls(errors.edad)} value={cliente.edad} onChange={(e) => setCliente({ ...cliente, edad: e.target.value })} />
                </Field>
              </div>
              <Field label="¿Qué problema o necesidad tienen cuando acuden a ti?" required bad={errors.problema}>
                <textarea className={inputCls(errors.problema)} rows={3} placeholder="¿Qué les duele, qué quieren resolver o conseguir?" value={cliente.problema} onChange={(e) => setCliente({ ...cliente, problema: e.target.value })} />
              </Field>
              <Field label="Momento o situación en la que te buscan" hint="Opcional">
                <textarea className={inputCls()} rows={2} placeholder="Ej.: acaban de comprar casa, su empresa está creciendo…" value={cliente.momento} onChange={(e) => setCliente({ ...cliente, momento: e.target.value })} />
              </Field>
              <Field label="¿Qué objeciones suelen poner antes de comprar?" required bad={errors.objeciones} hint='Lo que dicen para dudar: "es caro", "me lo tengo que pensar", "lo consulto con mi pareja"… Cuantas más nos digas, mejores anuncios haremos.'>
                <textarea className={inputCls(errors.objeciones)} rows={3} value={cliente.objeciones} onChange={(e) => setCliente({ ...cliente, objeciones: e.target.value })} />
              </Field>
              <Field label="¿Qué tipo de clientes NO quieres atraer?" required bad={errors.no} hint="El cliente que da problemas, regatea, no es rentable o no encaja contigo. Así evitamos atraerlos con la publicidad.">
                <textarea className={inputCls(errors.no)} rows={3} value={cliente.no} onChange={(e) => setCliente({ ...cliente, no: e.target.value })} />
              </Field>
              <Nav onBack={back} onNext={next} />
            </Card>
          )}

          {step === 'servicios' && (
            <Card eyebrow="Bloque 3 de 5" title="Tus servicios" sub="Primero los números globales del negocio y luego los servicios concretos.">
              <p className="mb-2 text-sm font-semibold">Datos globales (de todo el negocio)</p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Field label="Inversión media/mes en publicidad online (€)">
                  <input type="number" min={0} className={inputCls()} value={globales.inversion} onChange={(e) => setGlobales({ ...globales, inversion: e.target.value })} />
                </Field>
                <Field label="Nº de leads medio/mes">
                  <input type="number" min={0} className={inputCls()} value={globales.leads} onChange={(e) => setGlobales({ ...globales, leads: e.target.value })} />
                </Field>
                <Field label="Nº de clientes medio/mes">
                  <input type="number" min={0} className={inputCls()} value={globales.clientes} onChange={(e) => setGlobales({ ...globales, clientes: e.target.value })} />
                </Field>
              </div>

              <hr className="my-5 border-border/60" />

              <p className="mb-2 text-sm font-semibold">Añade los servicios que quieres potenciar</p>
              <Hint>
                <b>No nos pongas todo tu catálogo.</b> Añade solo los servicios que cumplan al menos uno: es el que <b>más vende</b> · el que <b>mejor funcionó</b> en publicidad · el de <b>más margen</b> · el que <b>quieres impulsar</b> este año.
                <br /><br />
                <b>Importante:</b> cuántos servicios llevamos a publicidad depende de tu presupuesto, el ticket de cada servicio y el coste por adquisición. Concentrar la inversión en 1-3 servicios suele ser más rentable que dispersarla.
              </Hint>

              <div className="space-y-4">
                {servicios.map((s, i) => (
                  <div key={i} className="animate-in fade-in slide-in-from-bottom-3 rounded-xl border border-border bg-background p-4 shadow-sm transition-shadow duration-300 hover:shadow-md">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-primary">Servicio #{i + 1}</span>
                      <button type="button" onClick={() => setServicios(servicios.filter((_, j) => j !== i))} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-all hover:border-destructive hover:text-destructive active:scale-95">
                        <Trash2 className="mr-1 inline h-3 w-3" /> Eliminar
                      </button>
                    </div>
                    <Field label="Servicio" required bad={errors[`svc_${i}_nombre`]}>
                      <input placeholder="Nombre del servicio" className={inputCls(errors[`svc_${i}_nombre`])} value={s.nombre} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, nombre: e.target.value } : x))} />
                    </Field>
                    <Field label="¿Qué problema resuelve? Defínelo" required bad={errors[`svc_${i}_definicion`]}>
                      <textarea rows={2} className={inputCls(errors[`svc_${i}_definicion`])} value={s.definicion} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, definicion: e.target.value } : x))} />
                    </Field>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <Field label="Precio o ticket medio" required bad={errors[`svc_${i}_precio`]}>
                        <input placeholder="Ej.: 1.200 € / desde 800 €" className={inputCls(errors[`svc_${i}_precio`])} value={s.precio} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, precio: e.target.value } : x))} />
                      </Field>
                      <Field label="Oferta irresistible" required bad={errors[`svc_${i}_oferta`]}>
                        <input placeholder="Lo que te hace imbatible" className={inputCls(errors[`svc_${i}_oferta`])} value={s.ofertaIrresistible} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, ofertaIrresistible: e.target.value } : x))} />
                      </Field>
                    </div>
                    <Hint>La <b>oferta irresistible</b> es lo que hace que el cliente te elija a TI y le quita el miedo: garantía, financiación, primera consulta gratis, bonus, resultados garantizados, prueba sin compromiso…</Hint>
                    <p className="mb-2 text-xs text-muted-foreground">Estos datos son <b>opcionales</b> si no los conoces:</p>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <Field label="Inversión media/mes (€)"><input type="number" min={0} className={inputCls()} value={s.inversionMes} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, inversionMes: e.target.value } : x))} /></Field>
                      <Field label="Nº leads medio/mes"><input type="number" min={0} className={inputCls()} value={s.leadsMes} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, leadsMes: e.target.value } : x))} /></Field>
                      <Field label="Nº clientes medio/mes"><input type="number" min={0} className={inputCls()} value={s.clientesMes} onChange={(e) => setServicios(servicios.map((x, j) => j === i ? { ...x, clientesMes: e.target.value } : x))} /></Field>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setServicios([...servicios, { nombre: '', definicion: '', precio: '', ofertaIrresistible: '', inversionMes: '', leadsMes: '', clientesMes: '' }])}
                className="mt-3 w-full rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 px-4 py-3.5 text-sm font-semibold transition-all duration-200 hover:border-primary hover:bg-primary/15 active:scale-[0.99]">
                <Plus className="mr-1 inline h-4 w-4" /> Añadir servicio
              </button>
              {errors.servicios && <ErrMsg msg="Añade al menos un servicio." />}
              <Nav onBack={back} onNext={next} />
            </Card>
          )}

          {step === 'proceso' && (
            <Card eyebrow="Bloque 4 de 5" title="Tu proceso de venta" sub="Cómo llega y cómo compra un cliente.">
              <Field label="¿Cómo llegan actualmente tus clientes?" required bad={errors.canales} hint="Marca todas las que uses y ordénalas de mayor a menor (1 = de donde más clientes llegan).">
                <div className="space-y-2">
                  {canales.map((c, i) => (
                    <div key={c.canal} className={`flex items-center gap-3 rounded-xl border bg-background px-3 py-2.5 transition-all duration-200 ${c.checked ? 'border-primary/40 shadow-sm' : 'border-border opacity-60'}`}>
                      <input type="checkbox" className="h-4 w-4 cursor-pointer accent-primary" checked={c.checked}
                        onChange={(e) => setCanales(rebuildRanks(canales.map((x, j) => j === i ? { ...x, checked: e.target.checked } : x)))} />
                      <span className="flex-1 text-sm">{c.canal}</span>
                      {c.checked && (
                        <select className="animate-in fade-in zoom-in-95 cursor-pointer rounded-lg border border-border bg-background px-2 py-1 text-sm duration-200" value={c.posicion}
                          onChange={(e) => setCanales(canales.map((x, j) => j === i ? { ...x, posicion: Number(e.target.value) } : x))}>
                          {Array.from({ length: canales.filter((x) => x.checked).length }, (_, k) => k + 1).map((n) => (
                            <option key={n} value={n}>{n}º</option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                  {canales.find((c) => c.canal === 'Otro')?.checked && (
                    <input placeholder="¿Cuál es ese otro canal?" className={inputCls()} value={canalOtro} onChange={(e) => setCanalOtro(e.target.value)} />
                  )}
                </div>
              </Field>

              <Field label="¿Cuánto suele tardar una persona en decidir la compra?" required bad={errors.tiempoDecision}>
                <select className={inputCls(errors.tiempoDecision)} value={tiempoDecision} onChange={(e) => setTiempoDecision(e.target.value)}>
                  <option value="">Selecciona…</option>
                  <option>Inmediato</option>
                  <option>Menos de 7 días</option>
                  <option>Entre 7 y 30 días</option>
                  <option>Más de 30 días</option>
                </select>
              </Field>

              <Field label="Explícanos tu proceso de venta" required bad={errors.pasos} hint='Describe el recorrido de un lead paso a paso. Ej.: Paso 1 · Nuevo Lead → "Entra por la landing y se registra en el CRM". Paso 2 · Llamada → "Lo llamamos en menos de 24h"…'>
                <div className="space-y-4">
                  {pasos.map((p, i) => {
                    const locked = i === 0; // Paso 1 fijo, no editable ni eliminable
                    return (
                      <div key={i} className={`animate-in fade-in slide-in-from-bottom-3 rounded-xl border bg-background p-4 shadow-sm duration-300 ${locked ? 'border-primary/30 bg-primary/[0.03]' : 'border-border'}`}>
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-primary">
                            Paso {i + 1}{locked && ' · fijo'}
                          </span>
                          {!locked && (
                            <button type="button" onClick={() => setPasos(pasos.filter((_, j) => j !== i))} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-all hover:border-destructive hover:text-destructive active:scale-95">
                              <Trash2 className="mr-1 inline h-3 w-3" /> Eliminar
                            </button>
                          )}
                        </div>
                        <Field label="Nombre del paso" required={!locked} bad={errors[`paso_${i}_nombre`]}>
                          <input placeholder="Ej.: Nuevo Lead" disabled={locked} className={`${inputCls(errors[`paso_${i}_nombre`])} ${locked ? 'cursor-not-allowed opacity-70' : ''}`} value={p.nombre} onChange={(e) => setPasos(pasos.map((x, j) => j === i ? { ...x, nombre: e.target.value } : x))} />
                        </Field>
                        <Field label="Descripción" required={!locked} bad={errors[`paso_${i}_desc`]}>
                          <textarea rows={2} placeholder="¿Qué ocurre en este paso y quién interviene?" disabled={locked} className={`${inputCls(errors[`paso_${i}_desc`])} ${locked ? 'cursor-not-allowed opacity-70' : ''}`} value={p.descripcion} onChange={(e) => setPasos(pasos.map((x, j) => j === i ? { ...x, descripcion: e.target.value } : x))} />
                        </Field>
                      </div>
                    );
                  })}
                </div>
                <button type="button" onClick={() => setPasos([...pasos, { nombre: '', descripcion: '' }])}
                  className="mt-3 w-full rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 px-4 py-3.5 text-sm font-semibold transition-all duration-200 hover:border-primary hover:bg-primary/15 active:scale-[0.99]">
                  <Plus className="mr-1 inline h-4 w-4" /> Añadir paso
                </button>
                {errors.pasos && <ErrMsg msg="El proceso de venta necesita al menos 2 pasos (el Paso 1 ya está fijo, añade al menos uno más)." />}
              </Field>
              <Nav onBack={back} onNext={next} />
            </Card>
          )}

          {step === 'cierre' && (
            <Card eyebrow="Bloque 5 de 5" title="Presupuesto" sub="Último paso. Ya casi está.">
              <Field label="Presupuesto mensual para publicidad online (€)" required bad={errors.presupuesto} hint="Inversión mensual en medios (lo que pagas a Meta/Google), sin contar honorarios. Indica una cifra en euros.">
                <input autoFocus type="number" min={0} step={50} inputMode="numeric" placeholder="Ej.: 1500" className={inputCls(errors.presupuesto)} value={presupuesto} onChange={(e) => setPresupuesto(e.target.value)} />
              </Field>
              <Nav onBack={back} onNext={handleSubmit} nextLabel={submitting ? 'Enviando…' : 'Enviar onboarding ✓'} loading={submitting} />
              {submitError && <ErrMsg msg={submitError} />}
            </Card>
          )}

          {step === 'gracias' && (
            <Card eyebrow="" title="" sub="">
              <div className="py-8 text-center">
                <div className="mx-auto mb-6 grid h-20 w-20 animate-in zoom-in-50 place-items-center rounded-full bg-emerald-500/15 duration-700">
                  <Check className="h-10 w-10 text-emerald-500" />
                </div>
                <h2 className="animate-in fade-in slide-in-from-bottom-2 font-display text-2xl font-semibold duration-500" style={{ animationDelay: '150ms', animationFillMode: 'backwards' }}>
                  ¡Gracias! Hemos recibido tu información
                </h2>
                <p className="animate-in fade-in slide-in-from-bottom-2 mt-2 text-sm text-muted-foreground duration-500" style={{ animationDelay: '300ms', animationFillMode: 'backwards' }}>
                  Nuestro equipo la está revisando. Te contactaremos muy pronto para diseñar tu estrategia.
                </p>
              </div>
            </Card>
          )}
        </div>

        <p className="mt-8 text-center text-xs text-muted-foreground/60">BeBoostUp · TRESPIEZAS CONSULTORÍA DIGITAL SLU</p>
      </div>
    </div>
  );
};

// ─── Sub-componentes ──────────────────────────────────────────────────────

const Card = ({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-border/70 bg-secondary/20 p-6 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.35)] backdrop-blur-sm md:p-7">
    {eyebrow && (
      <span className="mb-3 inline-block rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-primary">
        {eyebrow}
      </span>
    )}
    {title && <h2 className="mb-1 font-display text-xl font-semibold tracking-tight">{title}</h2>}
    {sub && <p className="mb-5 text-sm text-muted-foreground">{sub}</p>}
    {children}
  </section>
);

const Choice = ({ title, desc, selected, onClick, delay = 0 }: { title: string; desc: string; selected: boolean; onClick: () => void; delay?: number }) => (
  <button
    type="button"
    onClick={onClick}
    style={{ animationDelay: `${delay}ms`, animationFillMode: 'backwards' }}
    className={`group relative w-full animate-in fade-in slide-in-from-bottom-2 rounded-xl border-2 p-4 pr-12 text-left transition-all duration-200 active:scale-[0.99] ${
      selected
        ? 'border-primary bg-primary/10 shadow-[0_8px_30px_-12px_hsl(var(--primary)/0.5)] ring-4 ring-primary/10'
        : 'border-border bg-background hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md'
    }`}
  >
    <p className="text-sm font-semibold">{title}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
    <span className={`absolute right-4 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full transition-all duration-300 ${
      selected ? 'scale-100 bg-primary opacity-100' : 'scale-50 bg-border opacity-0 group-hover:scale-75 group-hover:opacity-40'
    }`}>
      <Check className="h-3.5 w-3.5 text-primary-foreground" />
    </span>
  </button>
);

const SubBlock = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="mt-4 animate-in fade-in slide-in-from-top-2 rounded-xl border border-dashed border-border bg-background/40 p-4 duration-300">
    <p className="mb-3 text-sm text-muted-foreground">{label}</p>
    {children}
  </div>
);

const Field = ({ label, required, bad, hint, children }: { label: string; required?: boolean; bad?: boolean; hint?: string; children: React.ReactNode }) => (
  <div className="mb-4">
    <label className="mb-1.5 block text-sm font-semibold">
      {label} {required && <span className="text-primary">*</span>}
    </label>
    {hint && <p className="mb-2 rounded-r-md border-l-2 border-primary/50 bg-primary/5 px-3 py-2 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    {children}
    {bad && <p className="mt-1 animate-in fade-in slide-in-from-top-1 text-xs text-destructive duration-200">Campo obligatorio</p>}
  </div>
);

const Hint = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-4 rounded-r-lg border-l-2 border-primary/60 bg-primary/5 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
    {children}
  </div>
);

const ErrMsg = ({ msg }: { msg: string }) => (
  <p className="mt-2 animate-in fade-in slide-in-from-top-1 text-xs text-destructive duration-200">{msg}</p>
);

const Nav = ({ onBack, onNext, nextLabel = 'Continuar', loading }: { onBack?: () => void; onNext: () => void; nextLabel?: string; loading?: boolean }) => (
  <div className="mt-7 flex items-center justify-between gap-3">
    {onBack ? (
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-5 py-3 text-sm text-muted-foreground transition-all duration-200 hover:border-primary/60 hover:text-foreground active:scale-95">
        <ArrowLeft className="h-4 w-4" /> Atrás
      </button>
    ) : (
      <span />
    )}
    <button
      type="button"
      onClick={onNext}
      disabled={loading}
      className="group inline-flex items-center gap-1.5 rounded-xl bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground shadow-[0_10px_30px_-10px_hsl(var(--primary)/0.6)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-10px_hsl(var(--primary)/0.7)] active:scale-95 disabled:opacity-60 disabled:hover:translate-y-0"
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {nextLabel}
      {!loading && <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />}
    </button>
  </div>
);

export default FormOnboarding;
