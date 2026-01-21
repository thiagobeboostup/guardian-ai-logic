import { useState, useRef, useEffect } from 'react';
import logo from '@/assets/logo.png';
import { Send } from 'lucide-react';

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
}

type ChatState = 'INITIAL' | 'SENDING_INITIAL' | 'WAITING_FOR_AI' | 'USER_CAN_TYPE';

const WEBHOOK_URL = 'https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/onboarding-webhook';

const ChatInterface = () => {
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

  // Send initial message on mount
  useEffect(() => {
    if (hasInitialized.current) return;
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
        const response = await fetch(WEBHOOK_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: initialContent, role: 'user' }),
        });

        if (response.ok) {
          const data = await response.text();
          const assistantMessage: Message = {
            id: (Date.now() + 1).toString(),
            content: data || '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.',
            role: 'assistant',
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, assistantMessage]);
        } else {
          const assistantMessage: Message = {
            id: (Date.now() + 1).toString(),
            content: '¡Bienvenido! Estoy aquí para ayudarte con tu proceso de onboarding.',
            role: 'assistant',
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, assistantMessage]);
        }
      } catch (error) {
        console.error('Error sending to webhook:', error);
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
  }, []);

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
      const response = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: userMessage.content, role: 'user' }),
      });

      if (response.ok) {
        const data = await response.text();
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: data || 'Gracias por tu mensaje. Estoy procesando tu solicitud...',
          role: 'assistant',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: 'Hubo un problema al procesar tu mensaje. Por favor, intenta de nuevo.',
          role: 'assistant',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      }
    } catch (error) {
      console.error('Error sending to webhook:', error);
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

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-center py-6 border-b border-border/50">
        <div className="flex items-center gap-4">
          <img src={logo} alt="Logo" className="h-10 md:h-12 w-auto" />
          <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-wide">
            <span className="text-foreground">ON</span>
            <span className="text-primary subtle-glow">BOARDING</span>
          </h1>
        </div>
      </header>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-4 max-w-4xl mx-auto w-full">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] md:max-w-[70%] p-4 rounded-2xl transition-all ${
                message.role === 'user'
                  ? 'bg-primary/15 border border-primary/30 text-foreground'
                  : 'bg-secondary text-secondary-foreground'
              }`}
            >
              <p className="text-sm md:text-base leading-relaxed font-light">{message.content}</p>
              <span className="text-xs text-muted-foreground mt-2 block opacity-70">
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
            <div className="bg-secondary p-4 rounded-2xl">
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
      <div className="p-4 md:p-6 border-t border-border/50">
        <div className="flex items-center gap-3 max-w-3xl mx-auto">
          <div className="flex-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              disabled={isInputDisabled}
              placeholder={isInputDisabled ? 'Esperando respuesta...' : 'Escribe tu mensaje...'}
              className="w-full bg-secondary/80 border border-border rounded-xl px-5 py-3.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </div>
          <button
            onClick={handleSend}
            disabled={!input.trim() || isInputDisabled}
            className="p-3.5 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed rounded-xl transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
          >
            <Send className="w-5 h-5 text-primary-foreground" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;
