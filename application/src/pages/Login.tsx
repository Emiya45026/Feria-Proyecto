import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '@/services/authService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Eye, EyeOff, Mail, LogIn, AlertCircle, Lock } from "lucide-react";
import { useLanguage } from '@/contexts/LanguageContext';
import { ForgotPasswordDialog } from '@/components/auth/ForgotPasswordDialog';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const navigate = useNavigate();
  const { language, setLanguage, t } = useLanguage();
  const isEs = language === 'es';

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLoginError('');

    try {
      await authService.login({ email, password });
      toast({
        title: t("loginSuccessful"),
        description: t("loginSuccessMessage"),
      });
      navigate('/dashboard');
    } catch (error) {
      console.error("Login error details:", error);

      if (error instanceof Error) {
        if (error.message.includes('Failed to authenticate') ||
            error.message.includes('Authentication failed') ||
            error.message.includes('Invalid credentials') ||
            error.message.includes('invalid email or password')) {
          setLoginError(t("invalidCredentials"));
        } else {
          setLoginError(error.message);
        }
      } else {
        setLoginError(t("authenticationFailed"));
      }

      toast({
        variant: "destructive",
        title: t("loginFailed"),
        description: error instanceof Error
          ? (error.message.includes('Failed to authenticate') ||
             error.message.includes('Authentication failed') ||
             error.message.includes('Invalid credentials') ||
             error.message.includes('invalid email or password'))
            ? t("invalidCredentials")
            : error.message
          : t("authenticationFailed"),
      });
    } finally {
      setLoading(false);
    }
  }, [email, password, navigate, t]);

  const togglePasswordVisibility = useCallback(() => {
    setShowPassword(prev => !prev);
  }, []);

  const handleEmailChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    setLoginError('');
  }, []);

  const handlePasswordChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setPassword(e.target.value);
    setLoginError('');
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center min-h-screen bg-background p-4">
      {/* Top Language Toggle */}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-0.5 border border-border bg-card p-0.5 rounded-sm">
        <button
          type="button"
          onClick={() => setLanguage("es")}
          className={`px-2.5 py-1 text-xs font-mono transition-colors duration-150 ${
            language === "es"
              ? "bg-primary text-primary-foreground font-medium"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          ES
        </button>
        <button
          type="button"
          onClick={() => setLanguage("en")}
          className={`px-2.5 py-1 text-xs font-mono transition-colors duration-150 ${
            language === "en"
              ? "bg-primary text-primary-foreground font-medium"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          EN
        </button>
      </div>

      {/* Editorial Card */}
      <div className="w-full max-w-md border border-border bg-card rounded-sm overflow-hidden">
        {/* Inverted Deep Olive Charcoal Masthead */}
        <div className="bg-[#39392F] text-[#FAF9F5] px-6 py-6 border-b border-border">
          <div className="flex items-center justify-between mb-4">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#DCCEC1]">
              VIPER / VIPERIDS • CONSOLA TI
            </span>
            <span className="font-mono text-[10px] text-[#B6AEAB]">v1.0</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-medium tracking-tight text-[#FAF9F5] leading-tight">
            {t("signInToYourAccount")}
          </h1>
          <p className="text-xs text-[#C6CAD3] mt-2 leading-relaxed">
            {isEs
              ? "Supervisión de infraestructura, inventario de activos, sondas de red y diagnóstico asistido por IA."
              : "Infrastructure supervision, IT asset inventory, live network probes, and AI-assisted diagnostics."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-5">
          {loginError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{loginError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground" htmlFor="email">
              {t("email")}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <Mail className="h-4 w-4 text-muted-foreground" />
              </div>
              <Input
                id="email"
                placeholder="admin@admin.com"
                type="email"
                value={email}
                onChange={handleEmailChange}
                required
                className="pl-9 text-sm h-10 bg-background border-border rounded-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground" htmlFor="password">
                {t("password")}
              </label>
              <button
                type="button"
                onClick={() => setShowForgotPassword(true)}
                className="text-xs text-foreground underline underline-offset-4 decoration-border hover:decoration-foreground transition-colors"
              >
                {t("forgot")}
              </button>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <Lock className="h-4 w-4 text-muted-foreground" />
              </div>
              <Input
                id="password"
                placeholder="••••••••••••"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={handlePasswordChange}
                required
                className="pl-9 pr-10 text-sm h-10 bg-background border-border rounded-sm"
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground transition-colors"
                onClick={togglePasswordVisibility}
                aria-label={showPassword ? (isEs ? "Ocultar contraseña" : "Hide password") : isEs ? "Mostrar contraseña" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full h-11 editorial-cta bg-primary text-primary-foreground hover:bg-primary/90 font-medium text-sm"
            disabled={loading}
          >
            {loading ? t("signingIn") : t("signIn")}
            {!loading && <LogIn className="ml-2 h-4 w-4" />}
          </Button>
        </form>
      </div>

      <div className="mt-6 text-center text-[11px] font-mono text-muted-foreground">
        <span>
          {isEs
            ? "Viper / ViperIDS — Plataforma de Infraestructura y Seguridad de Red"
            : "Viper / ViperIDS — Infrastructure & Network Security Platform"}
        </span>
      </div>

      <ForgotPasswordDialog
        open={showForgotPassword}
        onOpenChange={setShowForgotPassword}
      />
    </div>
  );
};

export default Login;
