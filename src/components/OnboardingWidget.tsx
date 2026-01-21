import { useState, useRef, useEffect } from 'react';
import logo from '@/assets/logo.png';
import { Send, ArrowRight, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
}

type WidgetState = 'LOGIN' | 'CHAT';
type ChatState = 'INITIAL' | 'SENDING_INITIAL' | 'WAITING_FOR_AI' | 'USER_CAN_TYPE';

const OnboardingWidget = () => {
  const [widgetState, setWidgetState] = useState<WidgetState>('LOGIN');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [chatState, setChatState] = useState<ChatState>('INITIAL');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasInitialized = useRef(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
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
      const { data, error } = await supabase
        .from('allowed_emails')
        .select('email')
        .eq('email', email.trim().toLowerCase())
        .maybeSingle();

      if (error) {
        console.error('Error checking email:', error);
        setEmailError('Error al verificar el email. Intenta de nuevo.');
        return;
      }

      if (!data) {
        setEmailError('Este email no está autorizado para el onboarding');
        return;
      }

      // Email found, proceed to chat
      setWidgetState('CHAT');
    } catch (error) {
      console.error('Error:', error);
      setEmailError('Error de conexión. Intenta de nuevo.');
    } finally {
      setIsCheckingEmail(false);
    }
  };

  const sendToWebhook = async (message: string): Promise<string> => {
    try {
      const { data, error } = await supabase.functions.invoke('onboarding-webhook', {
        body: { message, role: 'user', email: email.trim().toLowerCase() },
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

  // Send initial message when chat starts
  useEffect(() => {
    if (widgetState !== 'CHAT' || hasInitialized.current) return;
    hasInitialized.current = true;

    const sendInitialMessage = async () => {
      const initialContent = 'Hola, quiero comenzar con mi onboarding';
      
      const userMessage: Message = {
        id: Date.now().toString(),
        content: initialContent,
        role: 'user',
        timestamp: new Date(),
      };

      setMessages([userMessage]);
      setChatState('SENDING_INITIAL');

      try {
        const responseText = await sendToWebhook(initialContent);
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: responseText,
          role: 'assistant',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } catch (error) {
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.',
          role: 'assistant',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      }

      setChatState('USER_CAN_TYPE');
    };

    sendInitialMessage();
  }, [widgetState]);

  const handleSend = async () => {
    if (!input.trim() || chatState !== 'USER_CAN_TYPE') return;

    const userMessage: Message = {
      id: Date.now().toString(),
      content: input.trim(),
      role: 'user',
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setChatState('WAITING_FOR_AI');

    try {
      const responseText = await sendToWebhook(userMessage.content);
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: responseText,
        role: 'assistant',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: 'Error de conexión. Por favor, intenta de nuevo.',
        role: 'assistant',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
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

  if (widgetState === 'LOGIN') {
    return (
      <div className="flex flex-col h-full min-h-[400px] bg-background">
        {/* Header */}
        <header className="flex items-center justify-center py-6 border-b border-border/50">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Logo" className="h-8 w-auto" />
            <h1 className="font-display text-2xl font-semibold tracking-wide">
              <span className="text-foreground">ON</span>
              <span className="text-primary subtle-glow">BOARDING</span>
            </h1>
          </div>
        </header>

        {/* Login Form */}
        <div className="flex-1 flex items-center justify-center p-6">
          <form onSubmit={handleEmailSubmit} className="w-full max-w-sm space-y-4">
            <div className="text-center mb-6">
              <h2 className="text-xl font-medium text-foreground mb-2">Bienvenido</h2>
              <p className="text-sm text-muted-foreground">Ingresa tu email para comenzar</p>
            </div>

            <div className="space-y-2">
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailError('');
                }}
                placeholder="tu@email.com"
                className="w-full bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200"
                disabled={isCheckingEmail}
              />
              {emailError && (
                <p className="text-sm text-destructive px-1">{emailError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isCheckingEmail || !email.trim()}
              className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground font-medium rounded-xl px-4 py-3 transition-all duration-200"
            >
              {isCheckingEmail ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verificando...
                </>
              ) : (
                <>
                  Continuar
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[400px] bg-background">
      {/* Header */}
      <header className="flex items-center justify-center py-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-8 w-auto" />
          <h1 className="font-display text-2xl font-semibold tracking-wide">
            <span className="text-foreground">ON</span>
            <span className="text-primary subtle-glow">BOARDING</span>
          </h1>
        </div>
      </header>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] p-3 rounded-2xl transition-all ${
                message.role === 'user'
                  ? 'bg-primary/15 border border-primary/30 text-foreground'
                  : 'bg-secondary text-secondary-foreground'
              }`}
            >
              <p className="text-sm leading-relaxed">{message.content}</p>
              <span className="text-xs text-muted-foreground mt-1 block opacity-70">
                {message.timestamp.toLocaleTimeString('es-ES', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          </div>
        ))}
        
        {isWaitingForAI && (
          <div className="flex justify-start">
            <div className="bg-secondary p-3 rounded-2xl">
              <div className="flex space-x-1.5">
                <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-2 h-2 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
        
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-3 border-t border-border/50">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyPress}
            disabled={isInputDisabled}
            placeholder={isInputDisabled ? 'Esperando respuesta...' : 'Escribe tu mensaje...'}
            className="flex-1 bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isInputDisabled}
            className="p-3 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed rounded-xl transition-all duration-200"
          >
            <Send className="w-4 h-4 text-primary-foreground" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default OnboardingWidget;
