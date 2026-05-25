import { useState, useRef, useEffect, useMemo } from 'react';
import logo from '@/assets/logo.png';
import { Send, ArrowRight, Loader2, User, Users, Building2, MapPin, ShoppingBag, Check } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import OnboardingProgress from './OnboardingProgress';

interface AvatarCandidate {
  number: number;
  title: string;
  bullets: string[];
}

/**
 * Parse the 10-avatar block the agent emits at the end of sección 2.1.
 * Looking for repeated `**#N · Título**` headings followed by bullets.
 * Returns null unless we find at least 6 avatars (more lenient than 10 so
 * small variations in the LLM output still trigger the button UI).
 */
const parseAvatarCandidates = (text: string): AvatarCandidate[] | null => {
  const blockRe = /\*\*\s*#(\d{1,2})\s*[·•\-:–—]\s*([^*\n]+?)\s*\*\*([\s\S]*?)(?=\*\*\s*#\d{1,2}\s*[·•\-:–—]|\n\s*Elige|\n\s*Selecciona|$)/g;
  const candidates: AvatarCandidate[] = [];
  let match;
  while ((match = blockRe.exec(text)) !== null) {
    const number = Number(match[1]);
    const title = match[2].trim();
    const bullets = match[3]
      .split('\n')
      .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
      .filter((l) => l.length > 0 && !/^Elige|Selecciona/i.test(l));
    candidates.push({ number, title, bullets });
  }
  if (candidates.length < 6) return null;
  return candidates.sort((a, b) => a.number - b.number);
};
interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
}
type WidgetState = 'LOGIN' | 'INTRO' | 'CHAT';
type ChatState = 'LOADING_HISTORY' | 'READY_TO_START' | 'CONFIRMING_SELECTION' | 'SENDING_INITIAL' | 'WAITING_FOR_AI' | 'USER_CAN_TYPE';
const OnboardingWidget = () => {
  const [widgetState, setWidgetState] = useState<WidgetState>('LOGIN');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [chatState, setChatState] = useState<ChatState>('LOADING_HISTORY');
  const [conversationId, setConversationId] = useState<string | null>(null);
  // Lock anti-duplicado: una vez que send-brief responde OK para esta
  // conversación, bloqueamos cualquier nueva invocación (auto-detect en
  // mensajes posteriores, botón manual, etc.). Si falla, no lockeamos
  // para permitir un reintento manual.
  const briefSentRef = useRef<Set<string>>(new Set());
  const briefInFlightRef = useRef<Set<string>>(new Set());
  const [selectedCategoria, setSelectedCategoria] = useState<string | null>(null);
  const [pendingBusinessType, setPendingBusinessType] = useState<typeof businessTypes[0] | null>(null);
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [avatarSelection, setAvatarSelection] = useState<Set<number>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth'
    });
  };
  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  const validateEmail = (emailStr: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailStr);
  };
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    if (!email.trim()) {
      setEmailError('Por favor, ingresa tu email');
      return;
    }
    if (!validateEmail(email.trim())) {
      setEmailError('Por favor, ingresa un email válido');
      return;
    }
    setIsCheckingEmail(true);
    try {
      const {
        data,
        error
      } = await supabase.from('allowed_emails').select('email').eq('email', email.trim().toLowerCase()).maybeSingle();
      if (error) {
        console.error('Error checking email:', error);
        setEmailError('Error al verificar el email. Intenta de nuevo.');
        return;
      }
      if (!data) {
        setEmailError('Este email no está autorizado para el onboarding');
        return;
      }
      setWidgetState('INTRO');
    } catch (error) {
      console.error('Error:', error);
      setEmailError('Error de conexión. Intenta de nuevo.');
    } finally {
      setIsCheckingEmail(false);
    }
  };
  const saveMessage = async (convId: string, content: string, role: 'user' | 'assistant') => {
    try {
      await supabase.from('messages').insert({
        conversation_id: convId,
        content,
        role
      });
    } catch (error) {
      console.error('Error saving message:', error);
    }
  };
  const saveCategoria = async (convId: string, categoria: string) => {
    try {
      await supabase.from('conversations').update({
        categoria
      }).eq('id', convId);
    } catch (error) {
      console.error('Error saving categoria:', error);
    }
  };
  const isRamaA = (categoria: string | null): boolean => {
    if (!categoria) return false;
    return categoria.startsWith('A)') || categoria.toLowerCase().includes('marca personal');
  };

  const isEcommerce = (categoria: string | null): boolean => {
    if (!categoria) return false;
    return categoria.startsWith('E)') && categoria.toLowerCase().includes('ecommerce');
  };

  const isB2C = (categoria: string | null): boolean => {
    if (!categoria) return false;
    return categoria.startsWith('B)') || categoria.toLowerCase().includes('servicios b2c');
  };

  const isNegocioLocal = (categoria: string | null): boolean => {
    if (!categoria) return false;
    return categoria.startsWith('D)') || categoria.toLowerCase().includes('negocio local');
  };

  const isB2B = (categoria: string | null): boolean => {
    if (!categoria) return false;
    return categoria.startsWith('C)') || categoria.toLowerCase().includes('b2b');
  };

  const sendToRamaA = async (allMessages: Message[]): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('rama-a-chat', {
        body: {
          messages: allMessages.map(m => ({ role: m.role, content: m.content })),
          conversationId,
          email: email.trim().toLowerCase()
        }
      });
      if (error) {
        console.error('Rama A edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to Rama A:', error);
      throw error;
    }
  };

  const sendToEcommerce = async (allMessages: Message[]): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('ecommerce-chat', {
        body: {
          messages: allMessages.map(m => ({ role: m.role, content: m.content })),
          conversationId,
          email: email.trim().toLowerCase()
        }
      });
      if (error) {
        console.error('Ecommerce edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to Ecommerce:', error);
      throw error;
    }
  };
  const sendToB2C = async (allMessages: Message[]): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('b2c-chat', {
        body: {
          messages: allMessages.map(m => ({ role: m.role, content: m.content })),
          conversationId,
          email: email.trim().toLowerCase()
        }
      });
      if (error) {
        console.error('B2C edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to B2C:', error);
      throw error;
    }
  };

  const sendToNegocioLocal = async (allMessages: Message[]): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('negocio-local-chat', {
        body: {
          messages: allMessages.map(m => ({ role: m.role, content: m.content })),
          conversationId,
          email: email.trim().toLowerCase()
        }
      });
      if (error) {
        console.error('Negocio Local edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to Negocio Local:', error);
      throw error;
    }
  };

  const sendToB2B = async (allMessages: Message[]): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('b2b-chat', {
        body: {
          messages: allMessages.map(m => ({ role: m.role, content: m.content })),
          conversationId,
          email: email.trim().toLowerCase()
        }
      });
      if (error) {
        console.error('B2B edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to B2B:', error);
      throw error;
    }
  };

  const isOnboardingCompleted = (responseText: string): boolean => {
    // El bloque extracted_data se strippea server-side antes de llegar acá,
    // así que la detección no puede depender únicamente del JSON. Combinamos
    // varias huellas naturales del mensaje de cierre que los prompts ramas
    // emiten ("Hemos completado el onboarding ... El equipo analizará todo
    // esto ... ¡Gracias por tu tiempo!"). Cualquier match dispara send-brief.
    const patterns = [
      // JSON crudo, por si llegara a no haberse strippado en alguna rama.
      /["']?onboarding_completado["']?\s*:\s*true/i,
      // Variantes de "(hemos|he|se ha) (completado|terminado|finalizado) el onboarding".
      /\b(?:hemos|he|se\s+ha|hemos\s+terminado|completamos)\s+(?:completad[oa]|terminad[oa]|finalizad[oa])\s+(?:el\s+|todo\s+el\s+)?onboarding\b/i,
      // Orden inverso: "onboarding (de tu marca|de tu negocio) ... completado".
      /\bonboarding\b[^.\n]{0,80}\b(?:completad[oa]|terminad[oa]|finalizad[oa])\b/i,
      /\b(?:completad[oa]|terminad[oa]|finalizad[oa])\s+(?:el\s+|todo\s+el\s+|tu\s+)?onboarding\b/i,
      // Frases-firma del mensaje de cierre, presentes en los 5 ramas.
      /el\s+equipo\s+(?:analizar[aá]|revisar[aá]|preparar[aá])/i,
      /preparar[aá]\s+(?:una\s+)?propuesta\s+personalizada/i,
      /¡?gracias\s+por\s+tu\s+tiempo!?/i,
      // Versión vieja por compatibilidad.
      /todas las preguntas.*completadas/i,
    ];
    return patterns.some((p) => p.test(responseText));
  };

  const sendBriefToWebhook = async () => {
    if (!conversationId) return;
    if (briefSentRef.current.has(conversationId)) {
      console.log('Brief ya enviado para esta conversación, skip.');
      return;
    }
    if (briefInFlightRef.current.has(conversationId)) {
      console.log('Brief en vuelo para esta conversación, skip.');
      return;
    }
    briefInFlightRef.current.add(conversationId);
    try {
      console.log('Enviando brief via Edge Function send-brief...');
      const { data, error } = await supabase.functions.invoke('send-brief', {
        body: {
          email: email.trim().toLowerCase(),
          conversationId,
          categoria: selectedCategoria,
        }
      });
      if (error) {
        console.error('Error en send-brief:', error);
        // No retry automático: el botón "He finalizado" cumple ese rol si
        // el usuario quiere reintentar. Liberamos el flag para no bloquear.
        return;
      }
      console.log('Brief enviado exitosamente:', data);
      briefSentRef.current.add(conversationId);
    } catch (error) {
      console.error('Error enviando brief al webhook:', error);
    } finally {
      briefInFlightRef.current.delete(conversationId);
    }
  };

  const checkAndSendBriefWebhook = async (_allMessages: Message[], responseText: string) => {
    if (!isOnboardingCompleted(responseText)) return;
    if (conversationId && briefSentRef.current.has(conversationId)) return;
    console.log('Onboarding completado detectado!');
    // Pequeño delay para que el último mensaje termine de persistirse
    // antes de que send-brief lea la conversación.
    setTimeout(() => sendBriefToWebhook(), 2000);
  };

  const sendToWebhook = async (message: string, categoria: string | null): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('onboarding-webhook', {
        body: {
          message,
          role: 'user',
          email: email.trim().toLowerCase(),
          conversationId,
          categoria: categoria || null
        }
      });
      if (error) {
        console.error('Edge function error:', error);
        throw error;
      }
      return data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.';
    } catch (error) {
      console.error('Error sending to webhook:', error);
      throw error;
    }
  };
  useEffect(() => {
    if (widgetState !== 'CHAT') return;
    const loadOrCreateConversation = async () => {
      const userEmail = email.trim().toLowerCase();
      setChatState('LOADING_HISTORY');
      try {
        // Check for existing conversation
        const {
          data: existingConv,
          error: convError
        } = await supabase.from('conversations').select('id, categoria').eq('email', userEmail).order('created_at', {
          ascending: false
        }).limit(1).maybeSingle();
        if (convError) {
          console.error('Error fetching conversation:', convError);
        }
        let convId: string;
        if (existingConv) {
          convId = existingConv.id;
          setConversationId(convId);

          // Load saved categoria if exists
          if (existingConv.categoria) {
            setSelectedCategoria(existingConv.categoria);
          }

          // Load existing messages
          const {
            data: existingMessages,
            error: msgError
          } = await supabase.from('messages').select('*').eq('conversation_id', convId).order('created_at', {
            ascending: true
          });
          if (msgError) {
            console.error('Error fetching messages:', msgError);
          }
          if (existingMessages && existingMessages.length > 0) {
            const loadedMessages: Message[] = existingMessages.map(msg => ({
              id: msg.id,
              content: msg.content,
              role: msg.role as 'user' | 'assistant',
              timestamp: new Date(msg.created_at)
            }));
            setMessages(loadedMessages);
            setChatState('USER_CAN_TYPE');
            return;
          }
          
          // If conversation exists but has no messages, show business type selector
          if (!existingConv.categoria) {
            setChatState('READY_TO_START');
            return;
          }
        } else {
          // Create new conversation
          const {
            data: newConv,
            error: createError
          } = await supabase.from('conversations').insert({
            email: userEmail
          }).select('id').single();
          if (createError || !newConv) {
            console.error('Error creating conversation:', createError);
            setChatState('READY_TO_START');
            return;
          }
          convId = newConv.id;
          setConversationId(convId);
          // Show button to start conversation
          setChatState('READY_TO_START');
          return;
        }
        setChatState('USER_CAN_TYPE');
      } catch (error) {
        console.error('Error in loadOrCreateConversation:', error);
        setChatState('READY_TO_START');
      }
    };
    loadOrCreateConversation();
  }, [widgetState]);
  const businessTypes = [{
    id: 'marca-personal',
    letter: 'A',
    label: 'Marca Personal / Infoproductor',
    description: 'Cursos, mentorías, programas digitales',
    icon: User
  }, {
    id: 'b2c',
    letter: 'B',
    label: 'Servicios B2C',
    description: 'Coaching, consultoría, freelance',
    icon: Users
  }, {
    id: 'b2b',
    letter: 'C',
    label: 'B2B',
    description: 'Servicios o productos a empresas',
    icon: Building2
  }, {
    id: 'local',
    letter: 'D',
    label: 'Negocio Local',
    description: 'Establecimiento físico o zona geográfica',
    icon: MapPin
  }, {
    id: 'ecommerce',
    letter: 'E',
    label: 'Ecommerce',
    description: 'Productos físicos online',
    icon: ShoppingBag
  }];
  // Normaliza un nombre de empresa a un slug válido para Slack:
  // minúsculas, sin acentos, sin caracteres raros, espacios → guiones.
  const normalizeEmpresa = (raw: string): string =>
    (raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-{2,}/g, '-')
      .slice(0, 80);

  const handleSelectBusinessType = (businessType: typeof businessTypes[0]) => {
    if (!conversationId) return;
    setPendingBusinessType(businessType);
    setChatState('CONFIRMING_SELECTION');
  };

  const handleConfirmSelection = async (confirmed: boolean) => {
    if (!confirmed || !pendingBusinessType) {
      setPendingBusinessType(null);
      setCompanyNameInput('');
      setChatState('READY_TO_START');
      return;
    }

    const businessType = pendingBusinessType;
    const empresaSlug = normalizeEmpresa(companyNameInput);
    setPendingBusinessType(null);

    const categoria = `${businessType.letter}) ${businessType.label}`;
    setSelectedCategoria(categoria);
    await saveCategoria(conversationId!, categoria);

    // Persistimos el nombre normalizado de la empresa para que send-brief
    // y send-alerta lo usen como nombreempresa en los webhooks.
    if (empresaSlug && conversationId) {
      try {
        await supabase
          .from('conversations')
          .update({ nombre_empresa: empresaSlug })
          .eq('id', conversationId);
      } catch (err) {
        console.error('Error saving nombre_empresa:', err);
      }
    }
    setCompanyNameInput('');
    const initialContent = `Seleccioné: ${businessType.label}`;
    const userMessage: Message = {
      id: Date.now().toString(),
      content: initialContent,
      role: 'user',
      timestamp: new Date()
    };
    setMessages([userMessage]);
    setChatState('SENDING_INITIAL');
    await saveMessage(conversationId!, initialContent, 'user');
    try {
      let responseText: string;
      if (isRamaA(categoria)) {
        responseText = await sendToRamaA([userMessage]);
      } else if (isB2C(categoria)) {
        responseText = await sendToB2C([userMessage]);
      } else if (isNegocioLocal(categoria)) {
        responseText = await sendToNegocioLocal([userMessage]);
      } else if (isEcommerce(categoria)) {
        responseText = await sendToEcommerce([userMessage]);
      } else if (isB2B(categoria)) {
        responseText = await sendToB2B([userMessage]);
      } else {
        responseText = await sendToWebhook(initialContent, categoria);
      }
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: responseText,
        role: 'assistant',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, assistantMessage]);
      await saveMessage(conversationId!, responseText, 'assistant');
      await checkAndSendBriefWebhook([userMessage], responseText);
    } catch (error) {
      console.error('Error starting onboarding:', error);
    }
    setChatState('USER_CAN_TYPE');
  };
  const sendAsUser = async (content: string) => {
    if (!conversationId || chatState !== 'USER_CAN_TYPE') return;
    const userMessage: Message = {
      id: Date.now().toString(),
      content,
      role: 'user',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setChatState('WAITING_FOR_AI');
    await saveMessage(conversationId, userMessage.content, 'user');
    try {
      const all = [...messages, userMessage];
      let responseText: string;
      if (isRamaA(selectedCategoria)) responseText = await sendToRamaA(all);
      else if (isB2C(selectedCategoria)) responseText = await sendToB2C(all);
      else if (isNegocioLocal(selectedCategoria)) responseText = await sendToNegocioLocal(all);
      else if (isEcommerce(selectedCategoria)) responseText = await sendToEcommerce(all);
      else if (isB2B(selectedCategoria)) responseText = await sendToB2B(all);
      else responseText = await sendToWebhook(content, selectedCategoria);
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: responseText,
        role: 'assistant',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, assistantMessage]);
      await saveMessage(conversationId, responseText, 'assistant');
      await checkAndSendBriefWebhook([...all, assistantMessage], responseText);
    } catch (err) {
      console.error('Error sending:', err);
    }
    setChatState('USER_CAN_TYPE');
  };

  const handleConfirmAvatarSelection = async () => {
    if (avatarSelection.size === 0 || avatarSelection.size > 2) return;
    const nums = Array.from(avatarSelection).sort((a, b) => a - b);
    const content = nums.length === 1
      ? `Me quedo con el #${nums[0]}`
      : `Me quedo con el #${nums[0]} y el #${nums[1]}`;
    setAvatarSelection(new Set());
    await sendAsUser(content);
  };

  const handleSend = async () => {
    if (!input.trim() || chatState !== 'USER_CAN_TYPE' || !conversationId) return;
    const userMessage: Message = {
      id: Date.now().toString(),
      content: input.trim(),
      role: 'user',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setChatState('WAITING_FOR_AI');
    await saveMessage(conversationId, userMessage.content, 'user');
    try {
      let responseText: string;
      if (isRamaA(selectedCategoria)) {
        const allMessages = [...messages, userMessage];
        responseText = await sendToRamaA(allMessages);
      } else if (isB2C(selectedCategoria)) {
        const allMessages = [...messages, userMessage];
        responseText = await sendToB2C(allMessages);
      } else if (isNegocioLocal(selectedCategoria)) {
        const allMessages = [...messages, userMessage];
        responseText = await sendToNegocioLocal(allMessages);
      } else if (isEcommerce(selectedCategoria)) {
        const allMessages = [...messages, userMessage];
        responseText = await sendToEcommerce(allMessages);
      } else if (isB2B(selectedCategoria)) {
        const allMessages = [...messages, userMessage];
        responseText = await sendToB2B(allMessages);
      } else {
        responseText = await sendToWebhook(userMessage.content, selectedCategoria);
      }
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: responseText,
        role: 'assistant',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, assistantMessage]);
      await saveMessage(conversationId, responseText, 'assistant');
      await checkAndSendBriefWebhook([...messages, userMessage], responseText);
    } catch (error) {
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: 'Error de conexión. Por favor, intenta de nuevo.',
        role: 'assistant',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
      await saveMessage(conversationId, errorMessage.content, 'assistant');
    }
    setChatState('USER_CAN_TYPE');
  };
  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };
  const isInputDisabled = chatState !== 'USER_CAN_TYPE';
  const isWaitingForAI = chatState === 'SENDING_INITIAL' || chatState === 'WAITING_FOR_AI';
  const isLoadingHistory = chatState === 'LOADING_HISTORY';
  const isReadyToStart = chatState === 'READY_TO_START';
  const isConfirmingSelection = chatState === 'CONFIRMING_SELECTION';

  // Count user messages for progress calculation
  const userMessageCount = useMemo(() => messages.filter(m => m.role === 'user').length, [messages]);

  // Detecta si el onboarding ya cerró según el último mensaje del agente
  // para mostrar el botón final "He finalizado mi onboarding".
  const isFinished = useMemo(() => {
    const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
    return lastAssistant ? isOnboardingCompleted(lastAssistant.content) : false;
  }, [messages]);
  const [finishedConfirmed, setFinishedConfirmed] = useState(false);

  const handleFinishConfirm = async () => {
    setFinishedConfirmed(true);
    await sendBriefToWebhook();
  };
  if (widgetState === 'LOGIN') {
    return <div className="flex flex-col h-full min-h-[400px] bg-background">
        <header className="flex items-center justify-center py-6 border-b border-border/50">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="h-8 w-auto" />
            <h1 className="font-display text-2xl font-semibold tracking-wide">
              <span className="text-foreground">ON</span>
              <span className="text-primary subtle-glow">BOARDING</span>
            </h1>
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center p-6">
          <form onSubmit={handleEmailSubmit} className="w-full max-w-sm space-y-4">
            <div className="text-center mb-6">
              <img src={logo} alt="Logo" className="h-16 w-auto mx-auto mb-4" />
              <h2 className="text-xl font-medium text-foreground mb-2">Bienvenido</h2>
              <p className="text-sm text-muted-foreground">Ingresa tu email para comenzar</p>
            </div>

            <div className="space-y-2">
              <input type="email" value={email} onChange={e => {
              setEmail(e.target.value);
              setEmailError('');
            }} placeholder="tu@email.com" className="w-full bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200" disabled={isCheckingEmail} />
              {emailError && <p className="text-sm text-destructive px-1">{emailError}</p>}
            </div>

            <button type="submit" disabled={isCheckingEmail || !email.trim()} className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground font-medium rounded-xl px-4 py-3 transition-all duration-200">
              {isCheckingEmail ? <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verificando...
                </> : <>
                  Continuar
                  <ArrowRight className="w-4 h-4" />
                </>}
            </button>
          </form>
        </div>
      </div>;
  }
  if (widgetState === 'INTRO') {
    return <div className="flex flex-col h-full min-h-[400px] bg-background">
        <header className="flex items-center justify-center py-6 border-b border-border/50">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="h-8 w-auto" />
            <h1 className="font-display text-2xl font-semibold tracking-wide">
              <span className="text-foreground">ON</span>
              <span className="text-primary subtle-glow">BOARDING</span>
            </h1>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="text-center mb-6">
              <h2 className="text-xl font-semibold text-foreground mb-2">
                Bienvenido al Onboarding
              </h2>
            </div>

            <p className="text-foreground leading-relaxed">
              Este onboarding es el punto de partida de todo el trabajo que vamos a hacer juntos.
            </p>

            <p className="text-muted-foreground leading-relaxed">
              Durante aproximadamente 1 hora, te haremos una serie de preguntas clave que nos permitirán entender tu negocio en profundidad y evitar hasta 8 horas de reuniones innecesarias más adelante. Aquí no venimos a improvisar, venimos a construir una estrategia con cabeza.
            </p>

            <p className="text-foreground font-medium">
              De este proceso vamos a sacar tres pilares fundamentales:
            </p>

            <div className="space-y-4">
              <div className="bg-secondary/60 border border-border/50 rounded-xl p-4">
                <h3 className="text-primary font-semibold mb-2">🎯 Buyer Persona</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Definiremos con claridad quién es tu cliente ideal: qué le duele, qué desea, cómo decide y por qué te compra. Esto nos permite crear mensajes, anuncios y embudos que conecten de verdad y no disparen a ciegas.
                </p>
              </div>

              <div className="bg-secondary/60 border border-border/50 rounded-xl p-4">
                <h3 className="text-primary font-semibold mb-2">💡 Oferta</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Aterrizaremos exactamente qué vendes, cómo lo vendes y por qué alguien debería elegirte a ti y no a la competencia. Ajustar la oferta es clave para mejorar conversiones sin necesidad de aumentar presupuesto.
                </p>
              </div>

              <div className="bg-secondary/60 border border-border/50 rounded-xl p-4">
                <h3 className="text-primary font-semibold mb-2">📈 Pipeline</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Diseñaremos el recorrido completo del lead desde que entra hasta que se convierte en cliente (y más allá). Esto nos permite automatizar, medir y escalar sin perder control.
                </p>
              </div>
            </div>

            <div className="bg-primary/5 border border-primary/20 rounded-xl p-4">
              <p className="text-foreground font-medium mb-3">Con toda esta información podremos:</p>
              <ul className="space-y-2 text-muted-foreground text-sm">
                <li className="flex items-start gap-2">
                  <span className="text-primary">✓</span>
                  Plantear una estrategia realista y accionable
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-primary">✓</span>
                  Definir benchmarks claros desde el inicio
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-primary">✓</span>
                  Saber qué optimizar, cuándo hacerlo y por qué
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-primary">✓</span>
                  Enfocar el crecimiento con datos, no con suposiciones
                </li>
              </ul>
            </div>

            <p className="text-foreground leading-relaxed">
              Cuanto más preciso seas en tus respuestas, más rápido y más lejos podremos llegar juntos.
            </p>

            <p className="text-primary font-medium italic text-center">
              Este onboarding no es burocracia: es el mapa antes de empezar el viaje 🗺️
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-border/50">
          <button onClick={() => setWidgetState('CHAT')} className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium rounded-xl px-4 py-3 transition-all duration-200">
            ​Vamos a ello   
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>;
  }
  return <div className="flex flex-col h-full min-h-[400px] bg-background">
      <header className="flex items-center justify-center py-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-8 w-auto" />
          <h1 className="font-display text-2xl font-semibold tracking-wide">
            <span className="text-foreground">ON</span>
            <span className="text-primary subtle-glow">BOARDING</span>
          </h1>
        </div>
      </header>

      {/* Progress bar - only show when chat has started */}
      {messages.length > 0 && !isLoadingHistory && (
        <OnboardingProgress userMessageCount={userMessageCount} categoria={selectedCategoria} />
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {isLoadingHistory ? <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="ml-2 text-muted-foreground">Cargando historial...</span>
          </div> : isConfirmingSelection && pendingBusinessType ? <div className="flex-1 flex flex-col items-center justify-center py-6 px-4">
            <div className="text-center max-w-md w-full">
              <div className="text-left mb-6">
                <label className="block text-sm font-medium text-foreground mb-1.5">
                  ¿Cuál es el nombre de tu empresa?
                </label>
                <input
                  type="text"
                  value={companyNameInput}
                  onChange={(e) => setCompanyNameInput(e.target.value)}
                  placeholder="ej: mi-empresa"
                  autoFocus
                  className="w-full bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200"
                />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-3">
                ¿Estás seguro que tu negocio es un <span className="text-primary">{pendingBusinessType.label}</span>?
              </h3>
              <p className="text-sm text-muted-foreground mb-6 italic">
                (No serías el primero que ha fallado en la primera pregunta)
              </p>
              <div className="flex gap-3 justify-center">
                <button
                  onClick={() => handleConfirmSelection(false)}
                  className="px-6 py-3 bg-secondary hover:bg-secondary/80 border border-border rounded-xl text-foreground font-medium transition-all duration-200"
                >
                  No, cambiar
                </button>
                <button
                  onClick={() => handleConfirmSelection(true)}
                  disabled={!normalizeEmpresa(companyNameInput)}
                  className="px-6 py-3 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed rounded-xl text-primary-foreground font-medium transition-all duration-200"
                >
                  Sí, continuar
                </button>
              </div>
            </div>
          </div> : isReadyToStart ? <div className="flex-1 flex flex-col items-center justify-center py-6 px-2">
            <h3 className="text-lg font-medium text-foreground mb-1">¿Cuál es tu tipo de negocio?</h3>
            <p className="text-sm text-muted-foreground mb-5">Selecciona una opción para comenzar</p>
            <div className="w-full max-w-md space-y-2.5">
              {businessTypes.map(type => {
            const Icon = type.icon;
            return <button key={type.id} onClick={() => handleSelectBusinessType(type)} className="w-full flex items-center gap-4 p-4 bg-secondary/60 hover:bg-secondary border border-border/50 hover:border-primary/40 rounded-xl transition-all duration-200 group text-left">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center group-hover:bg-primary/20 group-hover:border-primary/40 transition-all duration-200">
                      <Icon className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground text-sm">{type.label}</p>
                      <p className="text-xs text-muted-foreground truncate">{type.description}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all duration-200" />
                  </button>;
          })}
            </div>
          </div> : <>
            {messages.map((message, idx) => {
              const isLast = idx === messages.length - 1;
              const candidates = message.role === 'assistant' ? parseAvatarCandidates(message.content) : null;
              const interactive = !!candidates && isLast && chatState === 'USER_CAN_TYPE';
              if (candidates) {
                const intro = message.content.split(/\*\*\s*#\d/)[0].trim();
                return (
                  <div key={message.id} className="flex justify-start">
                    <div className="w-full max-w-[95%] space-y-3">
                      {intro && (
                        <div className="bg-secondary text-secondary-foreground p-3 rounded-2xl">
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{intro}</p>
                        </div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {candidates.map((c) => {
                          const selected = avatarSelection.has(c.number);
                          const disabled = !interactive || (!selected && avatarSelection.size >= 2);
                          return (
                            <button
                              key={c.number}
                              type="button"
                              onClick={() => {
                                if (!interactive) return;
                                setAvatarSelection((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(c.number)) next.delete(c.number);
                                  else if (next.size < 2) next.add(c.number);
                                  return next;
                                });
                              }}
                              disabled={disabled}
                              className={`text-left p-3 rounded-xl border transition-all duration-200 ${
                                selected
                                  ? 'bg-primary/15 border-primary/60 ring-1 ring-primary/40'
                                  : interactive
                                    ? 'bg-secondary/60 hover:bg-secondary border-border/50 hover:border-primary/40'
                                    : 'bg-secondary/30 border-border/30 opacity-70 cursor-default'
                              }`}
                            >
                              <div className="flex items-start gap-2 mb-1.5">
                                <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ${
                                  selected ? 'bg-primary text-primary-foreground' : 'bg-primary/15 text-primary'
                                }`}>
                                  {selected ? <Check className="h-3.5 w-3.5" /> : `#${c.number}`}
                                </span>
                                <p className="font-medium text-sm leading-tight text-foreground">{c.title}</p>
                              </div>
                              <ul className="space-y-0.5 pl-8">
                                {c.bullets.map((b, i) => (
                                  <li key={i} className="text-[11px] text-muted-foreground leading-snug">
                                    {b}
                                  </li>
                                ))}
                              </ul>
                            </button>
                          );
                        })}
                      </div>
                      {interactive && (
                        <div className="flex items-center justify-between gap-3 bg-secondary/40 border border-border/50 rounded-xl p-3">
                          <span className="text-xs text-muted-foreground">
                            {avatarSelection.size === 0
                              ? 'Elige hasta 2'
                              : avatarSelection.size === 1
                                ? '1 seleccionado · podés elegir uno más'
                                : '2 seleccionados'}
                          </span>
                          <button
                            onClick={handleConfirmAvatarSelection}
                            disabled={avatarSelection.size === 0}
                            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground text-sm font-medium rounded-lg px-4 py-2 transition"
                          >
                            Confirmar
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] p-3 rounded-2xl transition-all ${message.role === 'user' ? 'bg-primary/15 border border-primary/30 text-foreground' : 'bg-secondary text-secondary-foreground'}`}>
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
                    <span className="text-xs text-muted-foreground mt-1 block opacity-70">
                      {message.timestamp.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}

            {isWaitingForAI && <div className="flex justify-start">
                <div className="bg-secondary p-3 rounded-2xl">
                  <div className="flex space-x-1.5">
                    <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{
                animationDelay: '0ms'
              }} />
                    <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{
                animationDelay: '150ms'
              }} />
                    <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{
                animationDelay: '300ms'
              }} />
                  </div>
                </div>
              </div>}
          </>}
        <div ref={messagesEndRef} />
      </div>

      {isFinished && widgetState === 'CHAT' && (
        <div className="p-3 border-t border-border/50 bg-emerald-500/5">
          {finishedConfirmed ? (
            <div className="flex items-center justify-center gap-2 py-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
              <ArrowRight className="w-4 h-4" /> ¡Onboarding enviado al equipo!
            </div>
          ) : (
            <button
              onClick={handleFinishConfirm}
              className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-medium rounded-xl px-4 py-3 transition-all duration-200"
            >
              He finalizado mi onboarding
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {!isFinished && (
        <div className="p-3 border-t border-border/50">
          <div className="flex items-center gap-2">
            <input type="text" value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyPress} disabled={isInputDisabled} placeholder={isInputDisabled ? 'Esperando respuesta...' : 'Escribe tu mensaje...'} className="flex-1 bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm" />
            <button onClick={handleSend} disabled={!input.trim() || isInputDisabled} className="p-3 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed rounded-xl transition-all duration-200">
              <Send className="w-4 h-4 text-primary-foreground" />
            </button>
          </div>
        </div>
      )}
    </div>;
};
export default OnboardingWidget;