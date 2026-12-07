import { Button } from "@/components/ui/button";
import { AuthUser, canUseTechnicalFeatures } from "@/services/authService";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Moon,
  PanelLeft,
  PanelLeftClose,
  Sun,
  Globe,
  Cpu,
  Activity,
  Bot,
  Bell,
  User,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useNavigate } from "react-router-dom";
import { useSidebar } from "@/contexts/SidebarContext";
import { useAIChat } from "@/contexts/AIChatContext";

interface HeaderProps {
  currentUser: AuthUser | null;
  onLogout: () => void;
}

export const Header = ({ currentUser, onLogout }: HeaderProps) => {
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const { sidebarCollapsed, toggleSidebar, isMobileOpen, toggleMobileMenu } = useSidebar();
  const { openChat } = useAIChat();
  const isTechnicalUser = canUseTechnicalFeatures(currentUser?.role);
  const [greeting, setGreeting] = useState<string>("");
  const navigate = useNavigate();

  useEffect(() => {
    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) setGreeting(t("goodMorning"));
      else if (hour >= 12 && hour < 18) setGreeting(t("goodAfternoon"));
      else setGreeting(t("goodEvening"));
    };
    updateGreeting();
  }, [language, t]);

  const avatarUrl = currentUser?.avatar || "";
  const isEs = language === "es";

  return (
    <header className="bg-background border-b border-border px-4 lg:px-6 flex justify-between items-center h-16 shrink-0 z-30">
      <div className="flex items-center gap-2 lg:gap-3">
        <Button variant="ghost" size="icon" onClick={toggleMobileMenu} className="lg:hidden h-8 w-8">
          {isMobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          className="hidden lg:flex h-8 w-8 text-muted-foreground hover:text-foreground"
        >
          {sidebarCollapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>

        <div className="flex items-center gap-2.5">
          <span className="hidden sm:inline-block h-1.5 w-1.5 rounded-full bg-[hsl(var(--clay))]" />
          <h1 className="text-base lg:text-lg font-display font-medium tracking-tight text-foreground truncate max-w-[180px] lg:max-w-none">
            {greeting}, {currentUser?.name || currentUser?.email?.split("@")[0] || (isEs ? "Operador" : "User")}
          </h1>
        </div>
      </div>

      <div className="flex items-center space-x-1.5 lg:space-x-2">
        <div className="hidden md:flex items-center space-x-1.5 mr-1">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs px-2.5"
            onClick={() => navigate("/assets")}
            title={t("assetsCommand", "menu")}
          >
            <Cpu className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
            {isEs ? "Activos" : "Assets"}
          </Button>
          {isTechnicalUser && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs px-2.5"
              onClick={() => navigate("/analyzer")}
              title={t("downLowAnalyzer", "menu")}
            >
              <Activity className="h-3.5 w-3.5 mr-1.5 text-[hsl(var(--clay))]" />
              {isEs ? "Analizador" : "Analyzer"}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs px-2.5"
            onClick={() => openChat()}
            title={
              isTechnicalUser
                ? isEs
                  ? "Abrir Chat IA (Técnico TI / Ejecutivo)"
                  : "Open AI Chat (Technical IT / Executive)"
                : isEs
                ? "Abrir Chat IA Ejecutivo"
                : "Open Executive AI Chat"
            }
          >
            <Bot className="h-3.5 w-3.5 mr-1.5 text-[hsl(var(--clay))]" />
            {isTechnicalUser
              ? isEs
                ? "Chat IA"
                : "AI Chat"
              : isEs
              ? "Chat Ejecutivo"
              : "Executive Chat"}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="w-8 h-8"
            onClick={() => navigate("/schedule-incident")}
            title={t("notifications")}
          >
            <Bell className="w-3.5 h-3.5" />
          </Button>
        </div>

        <Button
          variant="outline"
          size="icon"
          className="w-8 h-8 hidden sm:flex"
          onClick={toggleTheme}
          title={theme === "dark" ? (isEs ? "Modo papel claro" : "Light parchment mode") : isEs ? "Modo tinta oscuro" : "Dark ink mode"}
        >
          <span className="sr-only">{isEs ? "Cambiar tema" : "Toggle theme"}</span>
          {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="w-8 h-8">
              <span className="sr-only">{t("language")}</span>
              <Globe className="w-3.5 h-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => setLanguage("es")} className={language === "es" ? "bg-accent font-medium" : ""}>
              {t("spanish")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("en")} className={language === "en" ? "bg-accent font-medium" : ""}>
              {t("english")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("km")} className={language === "km" ? "bg-accent" : ""}>
              {t("khmer")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("de")} className={language === "de" ? "bg-accent" : ""}>
              {t("german")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("ko")} className={language === "ko" ? "bg-accent" : ""}>
              {t("korean")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("ja")} className={language === "ja" ? "bg-accent" : ""}>
              {t("japanese")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setLanguage("zhcn")} className={language === "zhcn" ? "bg-accent" : ""}>
              {t("simplifiedChinese")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="h-6 w-px bg-border mx-1 hidden sm:block" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Avatar className="h-8 w-8 rounded-sm cursor-pointer border border-border hover:border-foreground transition-colors duration-150">
              {avatarUrl ? (
                <AvatarImage src={avatarUrl} alt="Usuario" />
              ) : (
                <AvatarFallback className="rounded-sm bg-primary text-primary-foreground font-mono text-xs">
                  {currentUser?.name?.[0] || "C"}
                </AvatarFallback>
              )}
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="flex items-center gap-3 p-2">
              <Avatar className="h-9 w-9 rounded-sm border border-border">
                {avatarUrl ? (
                  <AvatarImage src={avatarUrl} alt="Usuario" />
                ) : (
                  <AvatarFallback className="rounded-sm bg-primary text-primary-foreground font-mono text-xs">
                    {currentUser?.name?.[0] || "C"}
                  </AvatarFallback>
                )}
              </Avatar>
              <div className="flex flex-col space-y-0.5 min-w-0">
                <span className="text-sm font-medium truncate">{currentUser?.name || (isEs ? "Administrador" : "User")}</span>
                <span className="text-xs text-muted-foreground truncate">{currentUser?.email}</span>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/profile")}>
              <User className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>{t("profile")}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate("/settings")}>
              <Settings className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>{t("settings")}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onLogout} className="text-destructive focus:text-destructive">
              <LogOut className="mr-2 h-4 w-4" />
              <span>{t("logout")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
};
