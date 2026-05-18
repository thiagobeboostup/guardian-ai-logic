import { Progress } from '@/components/ui/progress';

interface OnboardingProgressProps {
  userMessageCount: number;
  categoria?: string | null;
}

// Total approximate de mensajes-usuario por rama tras los trims:
//   B1 + B2.1 + selección avatar + B3 + B4. Sirve para llenar la barra
//   proporcional al avance real (preguntas trimmed = no 100% más con 100 msgs).
// Total aproximado de mensajes-usuario por rama (incluye apertura, selección
// de rama y todas las preguntas que quedan tras los trims). Lo afinamos a la
// realidad observada para que la barra refleje el avance verdadero.
const TOTAL_BY_RAMA: Record<string, number> = {
  rama_a: 30,
  b2c: 29,
  b2b: 40,
  local: 26,
  ecommerce: 81,
};

const detectRama = (categoria?: string | null): keyof typeof TOTAL_BY_RAMA => {
  if (!categoria) return 'rama_a';
  const c = categoria.toLowerCase();
  if (c.startsWith('a)') || c.includes('marca personal')) return 'rama_a';
  if (c.startsWith('b)') || c.includes('servicios b2c')) return 'b2c';
  if (c.startsWith('c)') || c.includes('b2b')) return 'b2b';
  if (c.startsWith('d)') || c.includes('negocio local')) return 'local';
  if (c.startsWith('e)') || c.includes('ecommerce')) return 'ecommerce';
  return 'rama_a';
};

// Cuatro hitos visuales — % aproximado donde termina cada bloque dentro
// del flujo trimmed (B1 contexto, B2 producto+avatar, B3 oferta, B4 KPIs).
const BLOCKS = [
  { name: 'Contexto', threshold: 24 },
  { name: 'Avatar', threshold: 58 },
  { name: 'Oferta', threshold: 85 },
  { name: 'KPIs', threshold: 100 },
];

const OnboardingProgress = ({ userMessageCount, categoria }: OnboardingProgressProps) => {
  const rama = detectRama(categoria);
  const estimatedTotal = TOTAL_BY_RAMA[rama];

  const progress = Math.min(Math.round((userMessageCount / estimatedTotal) * 100), 100);
  const currentBlock = BLOCKS.findIndex((b) => progress < b.threshold);
  const activeUpTo = currentBlock === -1 ? BLOCKS.length : currentBlock;

  return (
    <div className="px-4 py-3 border-b border-border/50 bg-secondary/30">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-muted-foreground">Progreso del Onboarding</span>
        <span className="text-xs font-medium text-primary">{progress}%</span>
      </div>

      <Progress
        value={progress}
        className="h-2 mb-2 [&>div]:shadow-[0_0_8px_hsl(var(--primary)/0.5)]"
      />

      <div className="flex justify-between px-2">
        {BLOCKS.map((block, index) => (
          <div
            key={block.name}
            className="flex flex-col items-center gap-1"
            title={block.name}
          >
            <div
              className={`w-2.5 h-2.5 rounded-full transition-all duration-500 ${
                index < activeUpTo
                  ? 'bg-primary shadow-[0_0_6px_hsl(var(--primary)/0.6)]'
                  : 'bg-muted-foreground/30'
              }`}
            />
            <span
              className={`text-[9px] uppercase tracking-wider transition-colors ${
                index < activeUpTo ? 'text-primary/80' : 'text-muted-foreground/50'
              }`}
            >
              {block.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default OnboardingProgress;
