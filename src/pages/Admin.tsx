import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ArrowRight, Loader2, Shield } from 'lucide-react';
import logo from '@/assets/logo.png';
import AdminPanel from '@/components/admin/AdminPanel';

type AdminState = 'LOGIN' | 'PANEL';

const Admin = () => {
  const [state, setState] = useState<AdminState>('LOGIN');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleLogin = async (e: React.FormEvent) => {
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

    setIsChecking(true);

    try {
      // Check if email has admin role
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('email', email.trim().toLowerCase())
        .eq('role', 'admin')
        .maybeSingle();

      if (error) {
        console.error('Error checking admin role:', error);
        setEmailError('Error al verificar permisos');
        return;
      }

      if (!data) {
        setEmailError('No tienes permisos de administrador');
        return;
      }

      setState('PANEL');
    } catch (error) {
      console.error('Error:', error);
      setEmailError('Error de conexión');
    } finally {
      setIsChecking(false);
    }
  };

  const handleLogout = () => {
    setState('LOGIN');
    setEmail('');
  };

  if (state === 'PANEL') {
    return <AdminPanel adminEmail={email.trim().toLowerCase()} onLogout={handleLogout} />;
  }

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-center py-6 border-b border-border/50">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-10 w-auto" />
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 text-primary" />
            <h1 className="font-display text-2xl font-semibold">Admin</h1>
          </div>
        </div>
      </header>

      {/* Login Form */}
      <div className="flex-1 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="w-full max-w-sm space-y-4">
          <div className="text-center mb-6">
            <h2 className="text-xl font-medium text-foreground mb-2">
              Panel de Administración
            </h2>
            <p className="text-sm text-muted-foreground">
              Ingresa tu email de administrador
            </p>
          </div>

          <div className="space-y-2">
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError('');
              }}
              placeholder="admin@email.com"
              className="w-full bg-secondary/80 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-secondary transition-all duration-200"
              disabled={isChecking}
            />
            {emailError && (
              <p className="text-sm text-destructive px-1">{emailError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isChecking || !email.trim()}
            className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground font-medium rounded-xl px-4 py-3 transition-all duration-200"
          >
            {isChecking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Verificando...
              </>
            ) : (
              <>
                Acceder
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Admin;
