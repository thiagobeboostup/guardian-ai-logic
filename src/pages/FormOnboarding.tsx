// Onboarding alternativo en formato formulario wizard (no chat).
// Convive con el chat conversacional de "/" — esta versión vive en /form.
// Misma infraestructura por detrás: guarda en conversations (email,
// categoria, extracted_data) y dispara send-brief al enviar, así el panel
// de admin y el webhook n8n funcionan igual con ambas estructuras.

import { useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import logo from '@/assets/logo.png';
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Trash2 } from 'lucide-react';

// ─── Tipos ────────────────────────────────────────────────────────────────

type StepKey = 'tipo' | 'otros' | 'negocio' | 'cliente' | 'servicios' | 'proceso' | 'cierre' | 'gracias';

interface Servicio {
  nombre: string;
  definicion: string;
  precio: string;
  ofertaIrresistible: string;
  inversionMes: string;
  leadsMes: string;
  clientesMes: string;
}

interface Paso {
  nombre: string;
  descripcion: string;
}

interface CanalRank {
  canal: string;
  checked: boolean;
  posicion: number;
}

const CANALES_BASE = [
  'Recomendación / boca a boca',
  'Google (búsqueda orgánica)',
  'Redes sociales (orgánico)',
  'Meta Ads (Facebook / Instagram)',
  'Google Ads',
  'Otro',
];

const STEP_NAMES: Record<StepKey, string> = {
  tipo: 'Tipo de negocio',
  otros: 'Tus datos',
  negocio: 'Tu negocio',
  cliente: 'Cliente ideal',
  servicios: 'Servicios',
  proceso: 'Proceso de venta',
  cierre: 'Presupuesto',
  gracias: 'Completado',
};

const FLOW_SERVICIOS: StepKey[] = ['tipo', 'negocio', 'cliente', 'servicios', 'proceso', 'cierre', 'gracias'];
const FLOW_OTROS: StepKey[] = ['tipo', 'otros', 'gracias'];

// ─── Componente ───────────────────────────────────────────────────────────

const FormOnboarding = () => {
  // Router
  const [tipoNegocio, setTipoNegocio] = useState('');
  const [servicioLugar, setServicioLugar] = useState('');
  const [servicioMercado, setServicioMercado] = useState('');

  // Rama OTROS
  const [otros, setOtros] = useState({ nombre: '', email: '', tel: '', empresa: '' });

  // Bloque 1
  const [negocio, setNegocio] = useState({
    empresaNombre: '', email: '', web: '', rrss: '',
    anios: '', equipo: '', sedes: '', localizacion: '', deptos: '',
    actividad: '', cobertura: '', diferenciador: '',
  });

  // Bloque 2
  const [cliente, setCliente] = useState({
    genero: '', edad: '', problema: '', momento: '', objeciones: '', no: '',
  });

  // Bloque 3
  const [globales, setGlobales] = useState({ inversion: '', leads: '', clientes: '' });
  const [servicios, setServicios] = useState<Servicio[]>([]);

  // Bloque 4
  const [canales, setCanales] = useState<CanalRank[]>(
    CANALES_BASE.map((c) => ({ canal: c, checked: false, posicion: 0 })),
  );
  const [canalOtro, setCanalOtro] = useState('');
  const [tiempoDecision, setTiempoDecision] = useState('');
  const [pasos, setPasos] = useState<Paso[]>([
    { nombre: 'Nuevo Lead', descripcion: 'Una nueva persona está interesada en nuestro producto/servicio' },
  ]);

  // Bloque 5
  const [presupuesto, setPresupuesto] = useState('');

  // Flujo
  const [idx, setIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [errors, setErrors] = useState<Record<string, boolean>>({});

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

  // ── Validación por paso ──
  const mark = (bad: Record<string, boolean>) => {
    setErrors(bad);
    return Object.keys(bad).length === 0;
  };

  const validateStep = (): boolean => {
    const bad: Record<string, boolean> = {};
    if (step === 'tipo') {
      if (!tipoNegocio) bad.tipoNegocio = true;
      if (tipoNegocio === 'Servicios' && !servicioLugar) bad.servicioLugar = true;
      if (servicioLugar === 'Fuera del local' && !servicioMercado) bad.servicioMercado = true;
    }
    if (step === 'otros') {
      if (!otros.nombre.trim()) bad.otrosNombre = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otros.email)) bad.otrosEmail = true;
      if (!otros.tel.trim()) bad.otrosTel = true;
    }
    if (step === 'negocio') {
      if (!negocio.empresaNombre.trim()) bad.empresaNombre = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(negocio.email)) bad.email = true;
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
      if (pasos.length === 0) bad.pasos = true;
      pasos.forEach((p, i) => {
        if (!p.nombre.trim()) bad[`paso_${i}_nombre`] = true;
        if (!p.descripcion.trim()) bad[`paso_${i}_desc`] = true;
      });
    }
    if (step === 'cierre') {
      if (!presupuesto.trim()) bad.presupuesto = true;
    }
    return mark(bad);
  };

  const next = () => {
    if (!validateStep()) return;
    setIdx((i) => Math.min(i + 1, flow.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const back = () => {
    setErrors({});
    setIdx((i) => Math.max(0, i - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ── Envío ──
  const collect = () => ({
    estructura: 'formulario',
    tipoNegocio,
    servicioLugar,
    servicioMercado,
    ...(tipoNegocio !== 'Servicios'
      ? { contacto: otros }
      : {
          negocio,
          cliente_ideal: cliente,
          datos_globales: globales,
          servicios,
          canales: canales
            .filter((c) => c.checked)
            .map((c) => ({ canal: c.canal === 'Otro' ? `Otro: ${canalOtro}` : c.canal, posicion: c.posicion }))
            .sort((a, b) => a.posicion - b.posicion),
          tiempoDecision,
          procesoVenta: pasos.map((p, i) => ({ paso: i + 1, ...p })),
          presupuesto,
        }),
  });

  const handleSubmit = async () => {
    if (!validateStep()) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = collect();
      const email = (tipoNegocio === 'Servicios' ? negocio.email : otros.email).trim().toLowerCase();
      const empresa = tipoNegocio === 'Servicios' ? negocio.empresaNombre : otros.empresa;

      // 1. Crear conversación con todo el formulario en extracted_data
      const { data: conv, error: convErr } = await supabase
        .from('conversations')
        .insert({
          email,
          categoria,
          nombre_empresa: empresa
            ? empresa.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
            : null,
          extracted_data: {
            campos_extraidos: payload,
            onboarding_completado: true,
            origen: 'formulario',
          },
        })
        .select('id')
        .single();
      if (convErr || !conv) throw convErr || new Error('No se pudo crear la conversación');

      // 2. Mensaje sintético con el resumen para que send-brief / n8n tengan
      //    contenido legible (el informe Claude se genera a partir de messages).
      await supabase.from('messages').insert([
        {
          conversation_id: conv.id,
          role: 'user',
          content: `[ONBOARDING POR FORMULARIO]\n${JSON.stringify(payload, null, 2)}`,
        },
        {
          conversation_id: conv.id,
          role: 'assistant',
          content: 'Onboarding completado vía formulario. onboarding_completado: true',
        },
      ]);

      // 3. Disparar el pipeline normal (webhook n8n + kpis si aplica)
      await supabase.functions.invoke('send-brief', {
        body: { email, conversationId: conv.id, categoria },
      });

      setIdx(flow.indexOf('gracias'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setSubmitError('No se pudo enviar. Inténtalo de nuevo en unos segundos.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Helpers de UI ──
  const inputCls = (bad?: boolean) =>
    `w-full bg-background border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/60 transition-all text-sm ${
      bad ? 'border-destructive' : 'border-border'
    }`;

  const rebuildRanks = (list: CanalRank[]): CanalRank[] => {
    const checkedCount = list.filter((c) => c.checked).length;
    let next = 1;
    return list.map((c) => {
      if (!c.checked) return { ...c, posicion: 0 };
      const pos = c.posicion >= 1 && c.posicion <= checkedCount ? c.posicion : next;
      next = pos + 1;
      return { ...c, posicion: pos };
    });
  };

  // ─── Render ───
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-5 py-8 pb-20">
        {/* Header */}
        <div className="mb-6 flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-10 w-auto" />
          <div>
            <h1 className="font-display text-lg font-semibold">Onboarding</h1>
            <p className="text-xs text-muted-foreground">Cuéntanos cómo es tu negocio para diseñar tu estrategia</p>
          </div>
        </div>

        {/* Progreso */}
        <div className="mb-7">
          <div className="h-2 overflow-hidden rounded-full border border-border bg-secondary/60">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>{STEP_NAMES[step]}</span>
            {step !== 'gracias' && <span>Paso {idx + 1} de {totalSteps}</span>}
          </div>
        </div>

        {/* ── PASO: TIPO ── */}
        {step === 'tipo' && (
          <Card eyebrow="Para empezar" title="¿Qué tipo de negocio tienes?" sub="Esto nos ayuda a hacerte las preguntas correctas.">
            <div className="space-y-3">
              {[
                { v: 'Infoproductor/Marca Personal', t: 'Infoproductor / Marca Personal', d: 'Vendes cursos, mentorías, formaciones o tu conocimiento.' },
                { v: 'Ecommerce', t: 'Ecommerce', d: 'Vendes productos físicos o digitales a través de una tienda online.' },
                { v: 'Servicios', t: 'Servicios', d: 'Ofreces un servicio profesional a tus clientes.' },
              ].map((o) => (
                <Choice key={o.v} title={o.t} desc={o.d} selected={tipoNegocio === o.v} onClick={() => { setTipoNegocio(o.v); if (o.v !== 'Servicios') { setServicioLugar(''); setServicioMercado(''); } }} />
              ))}
            </div>
            {errors.tipoNegocio && <ErrMsg msg="Selecciona un tipo de negocio." />}

            {tipoNegocio === 'Servicios' && (
              <SubBlock label="El servicio que ofreces, ¿dónde lo prestas?">
                <div className="space-y-3">
                  <Choice title="En mi local" desc="El cliente viene a tu sitio (Negocio Local)." selected={servicioLugar === 'Negocio Local'} onClick={() => { setServicioLugar('Negocio Local'); setServicioMercado(''); }} />
                  <Choice title="Fuera de mi local" desc="Prestas el servicio en casa del cliente, online o en sus instalaciones." selected={servicioLugar === 'Fuera del local'} onClick={() => setServicioLugar('Fuera del local')} />
                </div>
                {errors.servicioLugar && <ErrMsg msg="Indica dónde prestas el servicio." />}

                {servicioLugar === 'Fuera del local' && (
                  <SubBlock label="¿A quién le prestas el servicio?">
                    <div className="space-y-3">
                      <Choice title="B2B" desc="A otras empresas." selected={servicioMercado === 'B2B'} onClick={() => setServicioMercado('B2B')} />
                      <Choice title="B2C" desc="A particulares / consumidor final." selected={servicioMercado === 'B2C'} onClick={() => setServicioMercado('B2C')} />
                      <Choice title="Ambos" desc="A empresas y a particulares." selected={servicioMercado === 'Ambos'} onClick={() => setServicioMercado('Ambos')} />
                    </div>
                    {errors.servicioMercado && <ErrMsg msg="Indica a quién prestas el servicio." />}
                  </SubBlock>
                )}
              </SubBlock>
            )}
            <Nav onNext={next} />
          </Card>
        )}

        {/* ── PASO: OTROS (infoproducto / ecommerce) ── */}
        {step === 'otros' && (
          <Card eyebrow="Casi listo" title="Tenemos un onboarding específico para ti" sub="Por el tipo de negocio que has indicado, el equipo te enviará el cuestionario adecuado. Déjanos tus datos:">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Nombre y apellidos" required bad={errors.otrosNombre}>
                <input className={inputCls(errors.otrosNombre)} value={otros.nombre} onChange={(e) => setOtros({ ...otros, nombre: e.target.value })} />
              </Field>
              <Field label="Email" required bad={errors.otrosEmail}>
                <input type="email" className={inputCls(errors.otrosEmail)} value={otros.email} onChange={(e) => setOtros({ ...otros, email: e.target.value })} />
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

        {/* ── PASO: NEGOCIO ── */}
        {step === 'negocio' && (
          <Card eyebrow="Bloque 1 de 5" title="Tu negocio" sub="Lo básico para conocernos.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Nombre de la empresa" required bad={errors.empresaNombre}>
                <input className={inputCls(errors.empresaNombre)} value={negocio.empresaNombre} onChange={(e) => setNegocio({ ...negocio, empresaNombre: e.target.value })} />
              </Field>
              <Field label="Email de contacto" required bad={errors.email}>
                <input type="email" className={inputCls(errors.email)} value={negocio.email} onChange={(e) => setNegocio({ ...negocio, email: e.target.value })} />
              </Field>
            </div>
            <Field label="Página web" hint="Si no tienes, déjalo vacío">
              <input type="url" placeholder="https://" className={inputCls()} value={negocio.web} onChange={(e) => setNegocio({ ...negocio, web: e.target.value })} />
            </Field>
            <Field label="Redes sociales" hint="Pega los enlaces o @usuarios">
              <textarea className={inputCls()} rows={2} placeholder="Instagram, TikTok, LinkedIn, Facebook..." value={negocio.rrss} onChange={(e) => setNegocio({ ...negocio, rrss: e.target.value })} />
            </Field>

            <Hint>Lo dividimos en datos concretos para que no se te escape nada. Cuanto mejor te conozcamos, mejor afinamos la estrategia.</Hint>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field label="Años en activo" required bad={errors.anios}>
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

        {/* ── PASO: CLIENTE ── */}
        {step === 'cliente' && (
          <Card eyebrow="Bloque 2 de 5" title="Tu cliente ideal" sub="A quién queremos atraer (y a quién no).">
            <Hint>Te lo pedimos por partes para construir un perfil preciso. Piensa en tu <b>mejor</b> tipo de cliente, no en "cualquiera que pague".</Hint>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Género" required bad={errors.genero}>
                <select className={inputCls(errors.genero)} value={cliente.genero} onChange={(e) => setCliente({ ...cliente, genero: e.target.value })}>
                  <option value="">Selecciona…</option>
                  <option>Mayoritariamente hombres</option>
                  <option>Mayoritariamente mujeres</option>
                  <option>Ambos por igual</option>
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

        {/* ── PASO: SERVICIOS ── */}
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
                <div key={i} className="rounded-xl border border-border bg-background p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Servicio #{i + 1}</span>
                    <button type="button" onClick={() => setServicios(servicios.filter((_, j) => j !== i))} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:border-destructive hover:text-destructive">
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
              className="mt-3 w-full rounded-xl border-2 border-dashed border-primary/60 bg-primary/5 px-4 py-3.5 text-sm font-semibold transition hover:bg-primary/15">
              <Plus className="mr-1 inline h-4 w-4" /> Añadir servicio
            </button>
            {errors.servicios && <ErrMsg msg="Añade al menos un servicio." />}
            <Nav onBack={back} onNext={next} />
          </Card>
        )}

        {/* ── PASO: PROCESO ── */}
        {step === 'proceso' && (
          <Card eyebrow="Bloque 4 de 5" title="Tu proceso de venta" sub="Cómo llega y cómo compra un cliente.">
            <Field label="¿Cómo llegan actualmente tus clientes?" required bad={errors.canales} hint="Marca todas las que uses y ordénalas de mayor a menor (1 = de donde más clientes llegan).">
              <div className="space-y-2">
                {canales.map((c, i) => (
                  <div key={c.canal} className={`flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 ${!c.checked ? 'opacity-60' : ''}`}>
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={c.checked}
                      onChange={(e) => setCanales(rebuildRanks(canales.map((x, j) => j === i ? { ...x, checked: e.target.checked } : x)))} />
                    <span className="flex-1 text-sm">{c.canal}</span>
                    {c.checked && (
                      <select className="rounded-lg border border-border bg-background px-2 py-1 text-sm" value={c.posicion}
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
                {pasos.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border bg-background p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-primary">Paso {i + 1}</span>
                      <button type="button" onClick={() => setPasos(pasos.filter((_, j) => j !== i))} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:border-destructive hover:text-destructive">
                        <Trash2 className="mr-1 inline h-3 w-3" /> Eliminar
                      </button>
                    </div>
                    <Field label="Nombre del paso" required bad={errors[`paso_${i}_nombre`]}>
                      <input placeholder="Ej.: Nuevo Lead" className={inputCls(errors[`paso_${i}_nombre`])} value={p.nombre} onChange={(e) => setPasos(pasos.map((x, j) => j === i ? { ...x, nombre: e.target.value } : x))} />
                    </Field>
                    <Field label="Descripción" required bad={errors[`paso_${i}_desc`]}>
                      <textarea rows={2} placeholder="¿Qué ocurre en este paso y quién interviene?" className={inputCls(errors[`paso_${i}_desc`])} value={p.descripcion} onChange={(e) => setPasos(pasos.map((x, j) => j === i ? { ...x, descripcion: e.target.value } : x))} />
                    </Field>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setPasos([...pasos, { nombre: '', descripcion: '' }])}
                className="mt-3 w-full rounded-xl border-2 border-dashed border-primary/60 bg-primary/5 px-4 py-3.5 text-sm font-semibold transition hover:bg-primary/15">
                <Plus className="mr-1 inline h-4 w-4" /> Añadir paso
              </button>
            </Field>
            <Nav onBack={back} onNext={next} />
          </Card>
        )}

        {/* ── PASO: CIERRE ── */}
        {step === 'cierre' && (
          <Card eyebrow="Bloque 5 de 5" title="Presupuesto" sub="Último paso. Ya casi está.">
            <Field label="Presupuesto que quieres destinar a publicidad online" required bad={errors.presupuesto} hint="Inversión mensual en medios (lo que pagas a Meta/Google), sin contar honorarios. Si tienes un rango, dínoslo.">
              <input placeholder="Ej.: 1.500 €/mes (o 1.000-2.000 €/mes)" className={inputCls(errors.presupuesto)} value={presupuesto} onChange={(e) => setPresupuesto(e.target.value)} />
            </Field>
            <Nav onBack={back} onNext={handleSubmit} nextLabel={submitting ? 'Enviando…' : 'Enviar onboarding ✓'} loading={submitting} />
            {submitError && <ErrMsg msg={submitError} />}
          </Card>
        )}

        {/* ── PASO: GRACIAS ── */}
        {step === 'gracias' && (
          <Card eyebrow="" title="" sub="">
            <div className="py-6 text-center">
              <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-emerald-500/15">
                <Check className="h-10 w-10 text-emerald-500" />
              </div>
              <h2 className="font-display text-2xl font-semibold">¡Gracias! Hemos recibido tu información</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Nuestro equipo la está revisando. Te contactaremos muy pronto para diseñar tu estrategia.
              </p>
            </div>
          </Card>
        )}

        <p className="mt-8 text-center text-xs text-muted-foreground">BeBoostUp · TRESPIEZAS CONSULTORÍA DIGITAL SLU</p>
      </div>
    </div>
  );
};

// ─── Sub-componentes ──────────────────────────────────────────────────────

const Card = ({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-border bg-secondary/20 p-6 shadow-lg">
    {eyebrow && (
      <span className="mb-3 inline-block rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-primary">
        {eyebrow}
      </span>
    )}
    {title && <h2 className="mb-1 font-display text-xl font-semibold">{title}</h2>}
    {sub && <p className="mb-5 text-sm text-muted-foreground">{sub}</p>}
    {children}
  </section>
);

const Choice = ({ title, desc, selected, onClick }: { title: string; desc: string; selected: boolean; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full rounded-xl border-2 p-4 text-left transition-all ${
      selected ? 'border-primary bg-primary/10 ring-2 ring-primary/20' : 'border-border bg-background hover:border-primary/50'
    }`}
  >
    <p className="text-sm font-semibold">{title}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
  </button>
);

const SubBlock = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="mt-4 rounded-xl border border-dashed border-border bg-background/40 p-4">
    <p className="mb-3 text-sm text-muted-foreground">{label}</p>
    {children}
  </div>
);

const Field = ({ label, required, bad, hint, children }: { label: string; required?: boolean; bad?: boolean; hint?: string; children: React.ReactNode }) => (
  <div className="mb-4">
    <label className="mb-1.5 block text-sm font-semibold">
      {label} {required && <span className="text-primary">*</span>}
    </label>
    {hint && <p className="mb-2 border-l-2 border-primary/50 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">{hint}</p>}
    {children}
    {bad && <p className="mt-1 text-xs text-destructive">Campo obligatorio</p>}
  </div>
);

const Hint = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-4 rounded-r-lg border-l-2 border-primary/60 bg-primary/5 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
    {children}
  </div>
);

const ErrMsg = ({ msg }: { msg: string }) => <p className="mt-2 text-xs text-destructive">{msg}</p>;

const Nav = ({ onBack, onNext, nextLabel = 'Continuar', loading }: { onBack?: () => void; onNext: () => void; nextLabel?: string; loading?: boolean }) => (
  <div className="mt-6 flex items-center justify-between gap-3">
    {onBack ? (
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-5 py-3 text-sm text-muted-foreground transition hover:border-primary hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Atrás
      </button>
    ) : (
      <span />
    )}
    <button type="button" onClick={onNext} disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60">
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {nextLabel} {!loading && <ArrowRight className="h-4 w-4" />}
    </button>
  </div>
);

export default FormOnboarding;
