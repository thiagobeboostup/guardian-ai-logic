import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Plus, Trash2, Loader2, ArrowLeft, Shield } from 'lucide-react';
import logo from '@/assets/logo.png';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import OnboardingsManager from './OnboardingsManager';

interface AllowedEmail {
  id: string;
  email: string;
  created_at: string;
}

interface AdminPanelProps {
  adminEmail: string;
  onLogout: () => void;
}

const AdminPanel = ({ adminEmail, onLogout }: AdminPanelProps) => {
  const [emails, setEmails] = useState<AllowedEmail[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchEmails = async () => {
    try {
      const { data, error } = await supabase
        .from('allowed_emails')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setEmails(data || []);
    } catch (err) {
      console.error('Error fetching emails:', err);
      setError('Error al cargar los emails');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEmails();
  }, []);

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!newEmail.trim()) {
      setError('Por favor, ingresa un email');
      return;
    }

    if (!validateEmail(newEmail.trim())) {
      setError('Por favor, ingresa un email válido');
      return;
    }

    const emailExists = emails.some(
      (e) => e.email.toLowerCase() === newEmail.trim().toLowerCase()
    );
    if (emailExists) {
      setError('Este email ya está autorizado');
      return;
    }

    setIsAdding(true);

    try {
      const { error } = await supabase
        .from('allowed_emails')
        .insert({ email: newEmail.trim().toLowerCase() });

      if (error) throw error;

      setNewEmail('');
      await fetchEmails();
    } catch (err) {
      console.error('Error adding email:', err);
      setError('Error al agregar el email');
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteEmail = async (id: string, email: string) => {
    if (email.toLowerCase() === adminEmail.toLowerCase()) {
      setError('No puedes eliminar tu propio email');
      return;
    }

    setDeletingId(id);
    setError('');

    try {
      const { error } = await supabase
        .from('allowed_emails')
        .delete()
        .eq('id', id);

      if (error) throw error;
      await fetchEmails();
    } catch (err) {
      console.error('Error deleting email:', err);
      setError('Error al eliminar el email');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-8 w-auto" />
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary" />
            <h1 className="font-display text-xl font-semibold">Admin Panel</h1>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Salir
        </button>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-5xl mx-auto">
          <Tabs defaultValue="emails" className="w-full">
            <TabsList className="mb-6">
              <TabsTrigger value="emails">Emails autorizados</TabsTrigger>
              <TabsTrigger value="onboardings">Onboardings</TabsTrigger>
            </TabsList>

            <TabsContent value="emails" className="space-y-6 max-w-2xl">
          {/* Add Email Form */}
          <div className="bg-secondary/50 rounded-xl p-6 border border-border/50">
            <h2 className="text-lg font-medium mb-4">Agregar Email Autorizado</h2>
            <form onSubmit={handleAddEmail} className="flex gap-3">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value);
                  setError('');
                }}
                placeholder="nuevo@email.com"
                className="flex-1 bg-background border border-border rounded-lg px-4 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                disabled={isAdding}
              />
              <button
                type="submit"
                disabled={isAdding || !newEmail.trim()}
                className="flex items-center gap-2 bg-primary hover:bg-primary/90 disabled:bg-muted disabled:cursor-not-allowed text-primary-foreground font-medium rounded-lg px-4 py-2.5 transition-colors"
              >
                {isAdding ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Agregar
              </button>
            </form>
            {error && <p className="text-sm text-destructive mt-2">{error}</p>}
          </div>

          {/* Email List */}
          <div className="bg-secondary/50 rounded-xl p-6 border border-border/50">
            <h2 className="text-lg font-medium mb-4">
              Emails Autorizados ({emails.length})
            </h2>

            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : emails.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">
                No hay emails autorizados
              </p>
            ) : (
              <div className="space-y-2">
                {emails.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-background rounded-lg px-4 py-3 border border-border/30"
                  >
                    <div>
                      <p className="text-foreground">{item.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Agregado:{' '}
                        {new Date(item.created_at).toLocaleDateString('es-ES')}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteEmail(item.id, item.email)}
                      disabled={deletingId === item.id || item.email.toLowerCase() === adminEmail.toLowerCase()}
                      className="p-2 text-muted-foreground hover:text-destructive disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      title={item.email.toLowerCase() === adminEmail.toLowerCase() ? 'No puedes eliminar tu propio email' : 'Eliminar'}
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
            </TabsContent>

            <TabsContent value="onboardings">
              <OnboardingsManager />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
