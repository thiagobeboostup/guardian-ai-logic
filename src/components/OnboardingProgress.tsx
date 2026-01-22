import { Progress } from '@/components/ui/progress';

interface OnboardingProgressProps {
  userMessageCount: number;
  estimatedTotal?: number;
}

const BLOCKS = [
  { name: 'Contexto', threshold: 0 },
  { name: 'Cliente', threshold: 25 },
  { name: 'Oferta', threshold: 50 },
  { name: 'Operativa', threshold: 75 },
];

const OnboardingProgress = ({ 
  userMessageCount, 
  estimatedTotal = 50 
}: OnboardingProgressProps) => {
  // Calculate progress percentage (cap at 100)
  const progress = Math.min(Math.round((userMessageCount / estimatedTotal) * 100), 100);
  
  // Determine current block (1-4)
  const currentBlock = progress < 25 ? 1 : progress < 50 ? 2 : progress < 75 ? 3 : 4;

  return (
    <div className="px-4 py-3 border-b border-border/50 bg-secondary/30">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-muted-foreground">
          Progreso del Onboarding
        </span>
        <span className="text-xs font-medium text-primary">
          {progress}%
        </span>
      </div>
      
      <Progress value={progress} className="h-2 mb-2" />
      
      <div className="flex justify-between">
        {BLOCKS.map((block, index) => (
          <div 
            key={block.name}
            className={`flex flex-col items-center ${
              index + 1 <= currentBlock 
                ? 'text-primary' 
                : 'text-muted-foreground/50'
            }`}
          >
            <div 
              className={`w-2 h-2 rounded-full mb-1 ${
                index + 1 < currentBlock 
                  ? 'bg-primary' 
                  : index + 1 === currentBlock 
                    ? 'bg-primary animate-pulse' 
                    : 'bg-muted-foreground/30'
              }`} 
            />
            <span className="text-[10px] font-medium">{block.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default OnboardingProgress;
