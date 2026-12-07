#!/usr/bin/env bash
# ==============================================================================
# CEJJAS Monitor — Instalador y Asistente Interactivo para Linux (Kali/Ubuntu/Debian)
# Idiomas: Español / English
# Opciones: Instalación completa | Comprobar instalación | Herramientas complementarias
# ==============================================================================
set -euo pipefail

REPO_URL="${CEJJAS_REPO_URL:-https://github.com/Emiya45026/Feria-Proyecto.git}"
INSTALL_DIR="${CEJJAS_INSTALL_DIR:-$HOME/cejjas-monitor}"
LANG_CHOICE=""       # es | en (prompted interactively if unset)
ACTION=""            # install | check | tools (prompted interactively if unset)
MODE="auto"          # auto | docker | native
CLI_MODE="auto"
PORT="${CEJJAS_PORT:-8090}"
PORT_SET=0
ENGINE_PORT="${CEJJAS_ENGINE_PORT:-8091}"
WITH_TOOLS=0
CLI_WITH_TOOLS=0
INSTALL_SYSTEMD=0
CLI_INSTALL_SYSTEMD=0
AUTO_YES=0
NO_START=0
NON_INTERACTIVE=0

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
DIM='\033[2m'
BOLD='\033[1m'
NC='\033[0m'

# Helper for localized text: tr "texto español" "English text"
tr_msg() {
  if [[ "${LANG_CHOICE:-es}" == "en" ]]; then
    printf "%s" "$2"
  else
    printf "%s" "$1"
  fi
}

info()  { echo -e "${CYAN}[CEJJAS]${NC} $*"; }
ok()    { echo -e "${GREEN}[  OK  ]${NC} $*"; }
warn()  { echo -e "${YELLOW}[$(tr_msg "AVISO " "WARN  ")]${NC} $*"; }
err_l() { echo -e "${RED}[ERROR ]${NC} $*"; }
fail()  { echo -e "${RED}[ERROR ]${NC} $*" >&2; exit 1; }

usage() {
  cat <<'EOF'
CEJJAS Monitor — Linux / Kali Interactive Installer

Usage / Uso:
  ./scripts/install.sh [options]

Options / Opciones:
  --lang es|en                Idioma / Language (por defecto: interactivo)
  --action install|check|tools
                              Acción directa sin menú / Run action directly
  --mode auto|docker|native   Modo de instalación / Deployment mode
  --dir <path>                Carpeta de instalación / Target directory
  --port <port>               Puerto web/API (default: 8090)
  --engine-port <port>        Puerto del motor de sondas nativo (default: 8091)
  --with-tools                Instala Nmap, Nuclei y Prometheus + Blackbox (apt)
  --systemd                   Registra servicio systemd en modo nativo
  --no-start                  Prepara/compila sin iniciar servicios
  -y, --yes                   No pedir confirmaciones (modo desatendido)
  -h, --help                  Mostrar ayuda / Show help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --lang)        LANG_CHOICE="${2:-es}"; shift 2 ;;
    --action)      ACTION="${2:-install}"; NON_INTERACTIVE=1; shift 2 ;;
    --mode)        MODE="${2:-auto}"; CLI_MODE="$MODE"; shift 2 ;;
    --dir)         INSTALL_DIR="${2:-$INSTALL_DIR}"; shift 2 ;;
    --port)        PORT="${2:-8090}"; PORT_SET=1; shift 2 ;;
    --engine-port) ENGINE_PORT="${2:-8091}"; shift 2 ;;
    --with-tools)  WITH_TOOLS=1; CLI_WITH_TOOLS=1; shift ;;
    --systemd)     INSTALL_SYSTEMD=1; CLI_INSTALL_SYSTEMD=1; shift ;;
    --no-start)    NO_START=1; shift ;;
    -y|--yes)      AUTO_YES=1; shift ;;
    -h|--help)     usage; exit 0 ;;
    *)             fail "Opción desconocida / Unknown option: $1 (usa --help)" ;;
  esac
done

case "$MODE" in
  auto|docker|native) ;;
  *) fail "Modo inválido / Invalid mode: '$MODE' (auto|docker|native)" ;;
esac

if [[ -n "$LANG_CHOICE" && "$LANG_CHOICE" != "es" && "$LANG_CHOICE" != "en" ]]; then
  fail "Idioma inválido / Invalid language: '$LANG_CHOICE' (es|en)"
fi

if [[ -n "$ACTION" && "$ACTION" != "install" && "$ACTION" != "check" && "$ACTION" != "tools" ]]; then
  fail "Acción inválida / Invalid action: '$ACTION' (install|check|tools)"
fi

# Read user input cleanly even when executed via `curl ... | bash`
can_prompt() {
  [[ "$AUTO_YES" -eq 0 ]] && ([[ -t 0 ]] || [[ -r /dev/tty ]])
}

read_prompt() {
  local prompt_text="$1"
  local var_name="$2"
  local val=""
  if [[ -t 0 ]]; then
    read -r -p "$prompt_text" val || true
  elif [[ -r /dev/tty ]]; then
    read -r -p "$prompt_text" val </dev/tty || true
  fi
  printf -v "$var_name" "%s" "$val"
}

confirm_yes() {
  local prompt_es="$1"
  local prompt_en="$2"
  local default_yes="${3:-1}" # 1 = default Yes, 0 = default No
  if [[ "$AUTO_YES" -eq 1 ]] || ! can_prompt; then
    [[ "$default_yes" -eq 1 ]]
    return
  fi
  local suffix="[S/n]"
  if [[ "${LANG_CHOICE:-es}" == "en" ]]; then
    suffix="[Y/n]"
    [[ "$default_yes" -eq 0 ]] && suffix="[y/N]"
  else
    [[ "$default_yes" -eq 0 ]] && suffix="[s/N]"
  fi
  local ans=""
  read_prompt "$(tr_msg "$prompt_es" "$prompt_en") ${suffix}: " ans
  if [[ -z "$ans" ]]; then
    [[ "$default_yes" -eq 1 ]]
    return
  fi
  [[ "$ans" =~ ^[sSyY] ]]
}

pause_menu() {
  if [[ "$NON_INTERACTIVE" -eq 0 ]] && can_prompt; then
    local _dummy=""
    echo ""
    read_prompt "$(tr_msg "Presiona Enter para volver al menú..." "Press Enter to return to the menu...")" _dummy
  fi
}

detect_distro() {
  DISTRO_ID="linux"
  DISTRO_NAME="Linux"
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    source /etc/os-release
    DISTRO_ID="${ID:-linux}"
    DISTRO_NAME="${PRETTY_NAME:-${NAME:-Linux}}"
  fi
}

run_sudo() {
  if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    fail "$(tr_msg "Se requieren permisos sudo para ejecutar:" "Sudo privileges required to run:") $*"
  fi
}

detect_host_ip() {
  local ip=""
  if command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  if [[ -z "$ip" ]] && command -v ip >/dev/null 2>&1; then
    ip="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1); exit}' || true)"
  fi
  echo "${ip:-127.0.0.1}"
}

detect_existing_repo_dir() {
  if [[ -f "./docker-compose.yml" && -d "./application" && -d "./server/core_backend-server" ]]; then
    INSTALL_DIR="$(pwd)"
    return 0
  fi
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    local script_root
    script_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [[ -f "$script_root/docker-compose.yml" && -d "$script_root/application" ]]; then
      INSTALL_DIR="$script_root"
      return 0
    fi
  fi
  if [[ -f "$INSTALL_DIR/docker-compose.yml" && -d "$INSTALL_DIR/application" ]]; then
    return 0
  fi
  return 1
}

resolve_repo_dir() {
  if detect_existing_repo_dir; then
    ok "$(tr_msg "Usando repositorio local en:" "Using local repository at:") $INSTALL_DIR"
    return
  fi

  if ! command -v git >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      info "$(tr_msg "Instalando git y curl..." "Installing git and curl...")"
      run_sudo apt-get update -qq
      run_sudo apt-get install -y -qq git curl
    else
      fail "$(tr_msg "git no está instalado. Instálalo primero." "git is not installed. Please install it first.")"
    fi
  fi

  if [[ -d "$INSTALL_DIR/.git" ]]; then
    info "$(tr_msg "Actualizando repositorio existente en" "Updating existing repository in") $INSTALL_DIR..."
    git -C "$INSTALL_DIR" pull --ff-only || warn "$(tr_msg "No se pudo actualizar con git pull; usando versión local." "Could not run git pull; keeping local copy.")"
  else
    info "$(tr_msg "Clonando CEJJAS Monitor en" "Cloning CEJJAS Monitor into") $INSTALL_DIR..."
    git clone "$REPO_URL" "$INSTALL_DIR"
  fi
}

ensure_env_file() {
  if [[ ! -f "$INSTALL_DIR/.env" && -f "$INSTALL_DIR/.env.example" ]]; then
    cp "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env"
    if [[ "$PORT" != "8090" ]]; then
      sed -i "s/^CEJJAS_PORT=.*/CEJJAS_PORT=$PORT/" "$INSTALL_DIR/.env" 2>/dev/null || true
    fi
    ok "$(tr_msg "Archivo .env creado desde .env.example." "Created .env file from .env.example.")"
  else
    ok "$(tr_msg "Archivo .env existente conservado." "Kept existing .env file.")"
  fi
}

docker_is_ready() {
  command -v docker >/dev/null 2>&1 && (docker info >/dev/null 2>&1 || ([[ "${EUID:-$(id -u)}" -eq 0 ]] && docker info >/dev/null 2>&1))
}

install_native_deps() {
  local missing=()
  command -v node >/dev/null 2>&1 || missing+=("nodejs")
  command -v npm  >/dev/null 2>&1 || missing+=("npm")
  command -v go   >/dev/null 2>&1 || missing+=("golang-go")
  command -v curl >/dev/null 2>&1 || missing+=("curl")

  if [[ "${#missing[@]}" -eq 0 ]]; then
    ok "$(tr_msg "Dependencias de compilación listas (node, npm, go, curl)." "Build dependencies ready (node, npm, go, curl).")"
    return
  fi

  warn "$(tr_msg "Faltan dependencias para modo nativo:" "Missing dependencies for native mode:") ${missing[*]}"
  if command -v apt-get >/dev/null 2>&1; then
    if confirm_yes "¿Instalar dependencias faltantes automáticamente con apt?" "Install missing dependencies automatically with apt?" 1; then
      run_sudo apt-get update
      run_sudo apt-get install -y "${missing[@]}"
    else
      fail "$(tr_msg "Instala las dependencias faltantes:" "Please install missing dependencies:") ${missing[*]}"
    fi
  elif command -v dnf >/dev/null 2>&1; then
    if confirm_yes "¿Instalar dependencias faltantes con dnf?" "Install missing dependencies with dnf?" 1; then
      run_sudo dnf install -y nodejs npm golang curl
    else
      fail "$(tr_msg "Instala nodejs, npm, golang y curl." "Please install nodejs, npm, golang, and curl.")"
    fi
  elif command -v pacman >/dev/null 2>&1; then
    if confirm_yes "¿Instalar dependencias faltantes con pacman?" "Install missing dependencies with pacman?" 1; then
      run_sudo pacman -Sy --noconfirm nodejs npm go curl
    else
      fail "$(tr_msg "Instala nodejs, npm, go y curl." "Please install nodejs, npm, go, and curl.")"
    fi
  else
    fail "$(tr_msg "Instala manualmente:" "Install manually:") ${missing[*]}"
  fi
}

install_complementary_tools() {
  if ! command -v apt-get >/dev/null 2>&1; then
    warn "$(tr_msg "La instalación automática de herramientas solo está soportada vía apt (Kali/Debian/Ubuntu)." "Automatic tool installation is currently supported via apt (Kali/Debian/Ubuntu).")"
    return
  fi

  info "$(tr_msg "Instalando herramientas complementarias (Nmap, Nuclei, Prometheus + Blackbox Exporter)..." "Installing complementary tools (Nmap, Nuclei, Prometheus + Blackbox Exporter)...")"
  run_sudo apt-get update
  run_sudo apt-get install -y nmap prometheus prometheus-blackbox-exporter || warn "$(tr_msg "Algún paquete no estuvo disponible en apt." "One or more packages were unavailable via apt.")"
  run_sudo apt-get install -y nuclei || warn "$(tr_msg "nuclei no se encontró en apt; puedes instalarlo con: go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest" "nuclei was not found in apt; install later via: go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest")"

  if command -v systemctl >/dev/null 2>&1; then
    run_sudo systemctl enable --now prometheus 2>/dev/null || true
    run_sudo systemctl enable --now prometheus-blackbox-exporter 2>/dev/null || true
  fi
  if command -v nuclei >/dev/null 2>&1; then
    info "$(tr_msg "Actualizando plantillas de Nuclei..." "Updating Nuclei templates...")"
    nuclei -ut -silent 2>/dev/null || true
  fi
  ok "$(tr_msg "Herramientas complementarias configuradas." "Complementary tools configured.")"
}

wait_for_cejjas() {
  local url="http://127.0.0.1:${PORT}/api/cejjas/health"
  info "$(tr_msg "Esperando respuesta de salud en" "Waiting for health check at") $url ..."
  for _ in $(seq 1 40); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      ok "$(tr_msg "CEJJAS Monitor está saludable y respondiendo." "CEJJAS Monitor is healthy and responding.")"
      return 0
    fi
    sleep 1
  done
  warn "$(tr_msg "El servicio aún está iniciando; revisa los logs si tarda demasiado." "Service is still starting; inspect logs if it takes too long.")"
  return 0
}

deploy_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1 && confirm_yes "Docker no está instalado. ¿Instalar docker.io y docker-compose-plugin?" "Docker is not installed. Install docker.io and docker-compose-plugin?" 1; then
      run_sudo apt-get update
      run_sudo apt-get install -y docker.io docker-compose-plugin
      run_sudo systemctl enable --now docker
      run_sudo usermod -aG docker "$USER" 2>/dev/null || true
    else
      fail "$(tr_msg "Docker no está disponible. Instálalo o elige modo Nativo." "Docker is unavailable. Install Docker or select Native mode.")"
    fi
  fi

  local docker_cmd=(docker)
  if ! docker info >/dev/null 2>&1; then
    if run_sudo docker info >/dev/null 2>&1; then
      docker_cmd=(sudo docker)
    else
      fail "$(tr_msg "El demonio de Docker no está activo (sudo systemctl start docker)." "Docker daemon is not running (sudo systemctl start docker).")"
    fi
  fi

  ensure_env_file
  info "$(tr_msg "Construyendo e iniciando CEJJAS Monitor con Docker (imagen todo-en-uno)..." "Building and starting CEJJAS Monitor with Docker (all-in-one image)...")"
  cd "$INSTALL_DIR"
  CEJJAS_PORT="$PORT" "${docker_cmd[@]}" compose up -d --build

  if [[ "$NO_START" -eq 0 ]]; then
    wait_for_cejjas
  fi

  local host_ip
  host_ip="$(detect_host_ip)"
  echo ""
  echo -e "${BOLD}====================================================${NC}"
  echo -e "${GREEN}  $(tr_msg "CEJJAS Monitor desplegado con Docker" "CEJJAS Monitor deployed with Docker")${NC}"
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "URL local" "Local URL") : http://127.0.0.1:${PORT}"
  echo -e "  $(tr_msg "URL red  " "LAN URL  ") : http://${host_ip}:${PORT}"
  echo -e "  $(tr_msg "Acceso   " "Login    ") : admin@admin.com / admin (.env)"
  echo -e "  Logs      : docker compose logs -f"
  echo -e "  $(tr_msg "Detener  " "Stop     ") : docker compose down"
}

install_systemd_unit() {
  local service_user="${SUDO_USER:-$USER}"
  local unit_path="/etc/systemd/system/cejjas-monitor.service"
  info "$(tr_msg "Creando servicio systemd en" "Creating systemd service at") $unit_path..."
  run_sudo tee "$unit_path" >/dev/null <<EOF
[Unit]
Description=CEJJAS Monitor (Backend + Probe Engine)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${service_user}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=-${INSTALL_DIR}/.env
Environment=PB_HTTP_ADDR=0.0.0.0:${PORT}
Environment=PORT=${ENGINE_PORT}
Environment=PB_DATA_DIR=${INSTALL_DIR}/pb_data
Environment=PB_PUBLIC_DIR=${INSTALL_DIR}/dist/pb_public
Environment=CEJJAS_NO_BROWSER=1
ExecStart=${INSTALL_DIR}/dist/cejjas-monitor --no-browser --http=0.0.0.0:${PORT} --engine-port=${ENGINE_PORT}
Restart=on-failure
RestartSec=4

[Install]
WantedBy=multi-user.target
EOF
  run_sudo systemctl daemon-reload
  run_sudo systemctl enable --now cejjas-monitor.service
  ok "$(tr_msg "Servicio systemd cejjas-monitor habilitado y activo." "systemd service cejjas-monitor enabled and running.")"
}

deploy_native() {
  install_native_deps
  if [[ "$WITH_TOOLS" -eq 1 ]]; then
    install_complementary_tools
  fi
  ensure_env_file

  mkdir -p "$INSTALL_DIR/dist" "$INSTALL_DIR/pb_data"

  info "$(tr_msg "1/4 Compilando frontend React/Vite..." "1/4 Building React/Vite frontend...")"
  (
    cd "$INSTALL_DIR/application"
    if [[ -f package-lock.json ]]; then
      npm ci --no-audit --no-fund || npm install --no-audit --no-fund
    else
      npm install --no-audit --no-fund
    fi
    npm run build
  )
  rm -rf "$INSTALL_DIR/dist/pb_public"
  mkdir -p "$INSTALL_DIR/dist/pb_public"
  cp -R "$INSTALL_DIR/application/dist/." "$INSTALL_DIR/dist/pb_public/"
  ok "$(tr_msg "Frontend compilado en dist/pb_public." "Frontend built into dist/pb_public.")"

  info "$(tr_msg "2/4 Compilando backend principal (cejjas-backend)..." "2/4 Building main backend (cejjas-backend)...")"
  (
    cd "$INSTALL_DIR/server/core_backend-server"
    GOTOOLCHAIN=auto CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "$INSTALL_DIR/dist/cejjas-backend" ./cmd/cejjas
  )
  ok "$(tr_msg "Backend compilado." "Backend built.")"

  info "$(tr_msg "3/4 Compilando motor de sondas (cejjas-engine)..." "3/4 Building probe engine (cejjas-engine)...")"
  (
    cd "$INSTALL_DIR/server/service-operation"
    GOTOOLCHAIN=auto CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "$INSTALL_DIR/dist/cejjas-engine" .
  )
  ok "$(tr_msg "Motor de sondas compilado." "Probe engine built.")"

  info "$(tr_msg "4/4 Compilando lanzador unificado (cejjas-monitor)..." "4/4 Building unified launcher (cejjas-monitor)...")"
  (
    cd "$INSTALL_DIR/launcher"
    GOTOOLCHAIN=auto CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "$INSTALL_DIR/dist/cejjas-monitor" .
  )
  chmod +x "$INSTALL_DIR/dist/cejjas-monitor" "$INSTALL_DIR/dist/cejjas-backend" "$INSTALL_DIR/dist/cejjas-engine"
  ok "$(tr_msg "Lanzador compilado." "Launcher built.")"

  if [[ "$NO_START" -eq 0 ]]; then
    if [[ "$INSTALL_SYSTEMD" -eq 1 ]] && command -v systemctl >/dev/null 2>&1; then
      install_systemd_unit
    else
      pkill -f "$INSTALL_DIR/dist/cejjas-monitor" 2>/dev/null || true
      pkill -f "$INSTALL_DIR/dist/cejjas-backend" 2>/dev/null || true
      pkill -f "$INSTALL_DIR/dist/cejjas-engine" 2>/dev/null || true
      sleep 1

      mkdir -p "$INSTALL_DIR/pb_data/logs"
      info "$(tr_msg "Iniciando CEJJAS Monitor en segundo plano..." "Starting CEJJAS Monitor in background...")"
      (
        cd "$INSTALL_DIR"
        if [[ -f "$INSTALL_DIR/.env" ]]; then
          set -a
          # shellcheck disable=SC1091
          source "$INSTALL_DIR/.env" 2>/dev/null || true
          set +a
        fi
        nohup env \
          PB_HTTP_ADDR="0.0.0.0:${PORT}" \
          PORT="${ENGINE_PORT}" \
          PB_DATA_DIR="${INSTALL_DIR}/pb_data" \
          PB_PUBLIC_DIR="${INSTALL_DIR}/dist/pb_public" \
          CEJJAS_NO_BROWSER=1 \
          "$INSTALL_DIR/dist/cejjas-monitor" --no-browser --http="0.0.0.0:${PORT}" --engine-port="${ENGINE_PORT}" \
          >"$INSTALL_DIR/pb_data/logs/launcher.log" 2>&1 &
      )
    fi
    wait_for_cejjas
  fi

  local host_ip
  host_ip="$(detect_host_ip)"
  echo ""
  echo -e "${BOLD}====================================================${NC}"
  echo -e "${GREEN}  $(tr_msg "CEJJAS Monitor instalado en modo nativo" "CEJJAS Monitor installed in native mode") (${DISTRO_NAME})${NC}"
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "Carpeta  " "Directory") : ${INSTALL_DIR}"
  echo -e "  $(tr_msg "URL local" "Local URL") : http://127.0.0.1:${PORT}"
  echo -e "  $(tr_msg "URL red  " "LAN URL  ") : http://${host_ip}:${PORT}"
  echo -e "  $(tr_msg "Acceso   " "Login    ") : admin@admin.com / admin (.env)"
  if [[ "$INSTALL_SYSTEMD" -eq 1 ]]; then
    echo -e "  $(tr_msg "Estado   " "Status   ") : sudo systemctl status cejjas-monitor"
    echo -e "  Logs      : journalctl -u cejjas-monitor -f"
  else
    echo -e "  $(tr_msg "Iniciar  " "Start    ") : ${INSTALL_DIR}/dist/cejjas-monitor --http=0.0.0.0:${PORT}"
    echo -e "  $(tr_msg "Detener  " "Stop     ") : ${INSTALL_DIR}/scripts/stop-cejjas.sh"
    echo -e "  Logs      : tail -f ${INSTALL_DIR}/pb_data/logs/backend.log"
  fi
}

action_full_install() {
  resolve_repo_dir

  if [[ "$NON_INTERACTIVE" -eq 0 ]] && can_prompt; then
    echo ""
    echo -e "${BOLD}$(tr_msg "--- Configuración de Instalación Completa ---" "--- Full Installation Setup ---")${NC}"

    if [[ "$MODE" == "auto" ]]; then
      local docker_hint native_hint default_opt
      if docker_is_ready; then
        docker_hint="${GREEN}($(tr_msg "Docker listo" "Docker ready"))${NC}"
        default_opt="1"
      else
        docker_hint="${YELLOW}($(tr_msg "Docker no activo" "Docker not running"))${NC}"
        default_opt="2"
      fi
      if [[ "$DISTRO_ID" == "kali" ]]; then
        native_hint="${GREEN}($(tr_msg "Recomendado en Kali Linux" "Recommended on Kali Linux"))${NC}"
        default_opt="2"
      else
        native_hint="${DIM}($(tr_msg "Sin Docker — compila binarios locales" "No Docker — builds local binaries"))${NC}"
      fi

      echo -e "  1) Docker $(tr_msg "Todo-en-Uno (sin Node/Go locales)" "All-in-One (no local Node/Go)") ${docker_hint}"
      echo -e "  2) $(tr_msg "Nativo sin Docker" "Native without Docker") ${native_hint}"
      local m_choice=""
      read_prompt "$(tr_msg "Elige modo de despliegue" "Choose deployment mode") [${default_opt}]: " m_choice
      m_choice="${m_choice:-$default_opt}"
      if [[ "$m_choice" == "1" ]]; then
        MODE="docker"
      else
        MODE="native"
      fi
    fi

    local p_in=""
    read_prompt "$(tr_msg "Puerto web/API para CEJJAS Monitor" "Web/API port for CEJJAS Monitor") [${PORT}]: " p_in
    if [[ -n "$p_in" && "$p_in" =~ ^[0-9]+$ ]]; then
      PORT="$p_in"
    fi

    if [[ "$MODE" == "native" ]]; then
      if [[ "$WITH_TOOLS" -eq 0 ]] && command -v apt-get >/dev/null 2>&1; then
        if confirm_yes "¿Instalar también herramientas complementarias (Nmap, Nuclei, Prometheus + Blackbox)?" "Also install complementary tools (Nmap, Nuclei, Prometheus + Blackbox)?" 0; then
          WITH_TOOLS=1
        fi
      fi
      if [[ "$INSTALL_SYSTEMD" -eq 0 ]] && command -v systemctl >/dev/null 2>&1; then
        if confirm_yes "¿Registrar servicio systemd para iniciar automáticamente al arrancar el equipo?" "Register systemd service to auto-start on boot?" 0; then
          INSTALL_SYSTEMD=1
        fi
      fi
    fi
  elif [[ "$MODE" == "auto" ]]; then
    if docker_is_ready; then
      MODE="docker"
    else
      MODE="native"
    fi
    info "$(tr_msg "Modo seleccionado automáticamente:" "Auto-selected mode:") ${BOLD}${MODE}${NC}"
  fi

  if [[ "$MODE" == "docker" ]]; then
    deploy_docker
  else
    deploy_native
  fi
}

action_check_installation() {
  echo ""
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "Comprobación de Instalación — CEJJAS Monitor" "Installation Check — CEJJAS Monitor")"
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "Sistema" "System ") : ${DISTRO_NAME} ($(uname -m))"

  # 1. Repository & config
  if detect_existing_repo_dir; then
    ok "$(tr_msg "Repositorio encontrado en:" "Repository found at:") ${INSTALL_DIR}"
  else
    warn "$(tr_msg "Repositorio no encontrado todavía en:" "Repository not found yet at:") ${INSTALL_DIR}"
  fi

  if [[ -f "$INSTALL_DIR/.env" ]]; then
    ok "$(tr_msg "Archivo .env presente" ".env file present")"
    if grep -qE '^(DEEPSEEK_API_KEY|AI_API_KEY)=.+' "$INSTALL_DIR/.env" 2>/dev/null; then
      ok "$(tr_msg "API Key de IA configurada en .env (modo IA en vivo)" "AI API Key configured in .env (live AI mode)")"
    else
      warn "$(tr_msg "Sin API Key en .env (el Chat IA operará en modo heurístico local)" "No AI API Key in .env (AI Chat will use local heuristic mode)")"
    fi
  else
    warn "$(tr_msg "Archivo .env no existe aún (se crea desde .env.example al instalar)" ".env file missing (created from .env.example on install)")"
  fi

  # 2. Docker status
  echo ""
  info "$(tr_msg "Estado de Docker:" "Docker status:")"
  if command -v docker >/dev/null 2>&1; then
    if docker info >/dev/null 2>&1; then
      ok "$(tr_msg "Docker activo" "Docker daemon running") ($(docker --version 2>/dev/null | head -n1))"
      local containers
      containers="$(docker ps --filter "name=cejjas" --format "  - {{.Names}}: {{.Status}}" 2>/dev/null || true)"
      if [[ -n "$containers" ]]; then
        echo -e "${GREEN}${containers}${NC}"
      else
        warn "$(tr_msg "No hay contenedores cejjas-* en ejecución." "No cejjas-* containers currently running.")"
      fi
    else
      warn "$(tr_msg "Docker está instalado pero el servicio está detenido." "Docker is installed but the daemon is stopped.")"
    fi
  else
    echo -e "  ${DIM}○ $(tr_msg "Docker no instalado (no es obligatorio en modo nativo)" "Docker not installed (optional in native mode)")${NC}"
  fi

  # 3. Native binaries & systemd
  echo ""
  info "$(tr_msg "Estado de binarios nativos:" "Native binaries status:")"
  local native_ready=1
  for rel in "dist/cejjas-monitor" "dist/cejjas-backend" "dist/cejjas-engine" "dist/pb_public/index.html"; do
    if [[ -f "$INSTALL_DIR/$rel" ]]; then
      echo -e "  ${GREEN}✓${NC} $rel"
    else
      echo -e "  ${YELLOW}○${NC} $rel ($(tr_msg "no compilado" "not built"))"
      native_ready=0
    fi
  done

  if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files 2>/dev/null | grep -q "^cejjas-monitor.service"; then
    local svc_state
    svc_state="$(systemctl is-active cejjas-monitor.service 2>/dev/null || true)"
    if [[ "$svc_state" == "active" ]]; then
      ok "systemd cejjas-monitor.service: active"
    else
      warn "systemd cejjas-monitor.service: ${svc_state:-inactive}"
    fi
  fi

  local check_port="$PORT"
  if [[ "$PORT_SET" -eq 0 && -f "$INSTALL_DIR/.env" ]]; then
    local env_port=""
    env_port="$(grep -E '^CEJJAS_PORT=[0-9]+' "$INSTALL_DIR/.env" 2>/dev/null | head -n1 | cut -d'=' -f2 | tr -d '\r ' || true)"
    [[ -n "$env_port" ]] && check_port="$env_port"
  fi

  # 4. Live HTTP health check
  echo ""
  info "$(tr_msg "Prueba de conectividad en vivo" "Live HTTP health probe") (http://127.0.0.1:${check_port}/api/cejjas/health):"
  local health_json=""
  if command -v curl >/dev/null 2>&1; then
    health_json="$(curl -fsS --max-time 3 "http://127.0.0.1:${check_port}/api/cejjas/health" 2>/dev/null || true)"
  fi

  local host_ip
  host_ip="$(detect_host_ip)"
  if [[ -n "$health_json" ]]; then
    ok "$(tr_msg "CEJJAS Monitor RESPONDE correctamente" "CEJJAS Monitor is UP and responding")"
    if echo "$health_json" | grep -q '"engine_online":true'; then
      ok "$(tr_msg "Motor de sondas (cejjas-engine): EN LÍNEA" "Probe engine (cejjas-engine): ONLINE")"
    else
      warn "$(tr_msg "Motor de sondas (cejjas-engine): SIN RESPUESTA" "Probe engine (cejjas-engine): OFFLINE")"
    fi
    echo -e "  $(tr_msg "URL local" "Local URL") : http://127.0.0.1:${check_port}"
    echo -e "  $(tr_msg "URL red  " "LAN URL  ") : http://${host_ip}:${check_port}"
  else
    err_l "$(tr_msg "CEJJAS Monitor no responde en el puerto ${check_port}." "CEJJAS Monitor is not responding on port ${check_port}.")"
    if [[ "$native_ready" -eq 1 ]]; then
      echo -e "  ${DIM}-> $(tr_msg "Binarios compilados encontrados. Inícialo con:" "Compiled binaries found. Start with:") ${INSTALL_DIR}/dist/cejjas-monitor${NC}"
    else
      echo -e "  ${DIM}-> $(tr_msg "Ejecuta la opción 1 (Instalación completa) para instalar y arrancar." "Run option 1 (Full Installation) to install and start.")${NC}"
    fi
  fi
}

check_tool_row() {
  local name="$1"
  local bins="$2"
  local version_cmd="$3"
  local health_url="$4"
  local desc_es="$5"
  local desc_en="$6"

  local found=0
  local matched_bin=""
  local detail=""

  local IFS='|'
  local candidate
  for candidate in $bins; do
    if command -v "$candidate" >/dev/null 2>&1; then
      matched_bin="$candidate"
      found=1
      break
    fi
  done
  unset IFS

  if [[ -n "$matched_bin" ]]; then
    local ver=""
    local cmd_to_run="${version_cmd//__BIN__/$matched_bin}"
    ver="$(eval "$cmd_to_run" 2>/dev/null | head -n1 | tr -d '\r' | cut -c1-52 || true)"
    detail="$(command -v "$matched_bin")${ver:+ — $ver}"
  fi

  if [[ -n "$health_url" ]] && command -v curl >/dev/null 2>&1; then
    if curl -fsS --max-time 2 "$health_url" >/dev/null 2>&1; then
      found=1
      detail="${detail:+${detail} | }HTTP OK (${health_url})"
    fi
  fi

  if [[ "$found" -eq 1 ]]; then
    echo -e "  ${GREEN}✓${NC} ${BOLD}${name}${NC} — $(tr_msg "$desc_es" "$desc_en")"
    echo -e "      ${DIM}${detail}${NC}"
    return 0
  else
    echo -e "  ${YELLOW}○${NC} ${BOLD}${name}${NC} — $(tr_msg "$desc_es" "$desc_en") ${YELLOW}[$(tr_msg "No detectado" "Not detected")]${NC}"
    return 1
  fi
}

action_check_tools() {
  echo ""
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "Comprobación de Herramientas Complementarias" "Complementary Tools Check")"
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  $(tr_msg "Entorno" "Environment") : ${DISTRO_NAME} ($(uname -m))"
  echo ""

  local core_ok=0
  local core_total=4
  echo -e "${BOLD}$(tr_msg "Bloque 1 — Directas (sin token de sensor, multiplataforma):" "Tier 1 — Direct (zero sensor token, cross-platform):")${NC}"
  check_tool_row "Nmap" "nmap" "nmap --version | head -n1" "" \
    "Puertos y servicios abiertos" "Open ports & service discovery" && core_ok=$((core_ok+1)) || true
  check_tool_row "Nuclei" "nuclei" "nuclei -version 2>&1 | head -n1" "" \
    "Vulnerabilidades, TLS y cabeceras" "Vulnerabilities, TLS & headers" && core_ok=$((core_ok+1)) || true
  check_tool_row "Prometheus" "prometheus" "prometheus --version 2>&1 | head -n1" "http://127.0.0.1:9090/-/healthy" \
    "Métricas históricas y contraste" "Time-series metrics & cross-check" && core_ok=$((core_ok+1)) || true
  check_tool_row "Blackbox Exporter" "prometheus-blackbox-exporter|blackbox_exporter" "__BIN__ --version 2>&1 | head -n1" "http://127.0.0.1:9115/-/healthy" \
    "Sondas HTTP/TCP/ICMP/SSL para Prometheus" "HTTP/TCP/ICMP/SSL prober for Prometheus" && core_ok=$((core_ok+1)) || true

  echo ""
  echo -e "${BOLD}$(tr_msg "Bloque 2 — Opcionales de Seguridad / Logs (Linux / Servidores):" "Tier 2 — Optional Security & Logs (Linux / Servers):")${NC}"
  check_tool_row "Snort 3" "snort" "snort -V 2>&1 | grep -i version | head -n1" "" \
    "IDS de red por firmas (alert_json)" "Signature-based network IDS (alert_json)" || true
  check_tool_row "Suricata" "suricata" "suricata -V 2>&1 | head -n1" "" \
    "IDS/NSM moderno (eve.json: DNS/TLS/flujos)" "Modern IDS/NSM (eve.json: DNS/TLS/flows)" || true
  check_tool_row "Grafana Loki" "loki" "loki --version 2>&1 | head -n1" "http://127.0.0.1:3100/ready" \
    "Logs centralizados de servicios" "Centralized application/service logs" || true
  check_tool_row "CrowdSec" "cscli" "cscli version 2>&1 | head -n1" "" \
    "Protección ligera contra fuerza bruta" "Lightweight brute-force protection" || true

  echo ""
  info "$(tr_msg "Resumen Bloque 1:" "Tier 1 Summary:") ${BOLD}${core_ok}/${core_total}${NC} $(tr_msg "herramientas listas." "tools ready.")"

  if [[ "$core_ok" -lt "$core_total" ]] && command -v apt-get >/dev/null 2>&1; then
    echo ""
    if confirm_yes "¿Deseas instalar ahora las herramientas faltantes del Bloque 1 (Nmap, Nuclei, Prometheus + Blackbox)?" "Install missing Tier 1 tools now (Nmap, Nuclei, Prometheus + Blackbox)?" 0; then
      install_complementary_tools
    fi
  fi
}

select_language() {
  if [[ -n "$LANG_CHOICE" ]]; then
    return
  fi
  if ! can_prompt; then
    LANG_CHOICE="es"
    return
  fi

  echo ""
  echo -e "${BOLD}====================================================${NC}"
  echo -e "  CEJJAS Monitor — Instalador / Installer"
  echo -e "${BOLD}====================================================${NC}"
  echo "  1) Español"
  echo "  2) English"
  echo ""
  local choice=""
  read_prompt "Selecciona idioma / Select language [1]: " choice
  case "${choice:-1}" in
    2|en|EN|english|English) LANG_CHOICE="en" ;;
    *) LANG_CHOICE="es" ;;
  esac
}

interactive_menu() {
  while true; do
    echo ""
    echo -e "${BOLD}====================================================${NC}"
    echo -e "  CEJJAS Monitor — $(tr_msg "Menú Principal" "Main Menu")"
    echo -e "  ${DIM}${DISTRO_NAME} ($(uname -m))${NC}"
    echo -e "${BOLD}====================================================${NC}"
    echo -e "  1) $(tr_msg "Instalación completa (Docker o Nativo)" "Full installation (Docker or Native)")"
    echo -e "  2) $(tr_msg "Comprobar instalación actual" "Check current installation")"
    echo -e "  3) $(tr_msg "Comprobar herramientas complementarias" "Check complementary tools")"
    echo -e "  4) $(tr_msg "Cambiar idioma (Español / English)" "Switch language (Español / English)")"
    echo -e "  0) $(tr_msg "Salir" "Exit")"
    echo ""

    local opt=""
    read_prompt "$(tr_msg "Elige una opción" "Choose an option") [1]: " opt
    case "${opt:-1}" in
      1)
        MODE="$CLI_MODE"
        WITH_TOOLS="$CLI_WITH_TOOLS"
        INSTALL_SYSTEMD="$CLI_INSTALL_SYSTEMD"
        action_full_install
        pause_menu
        ;;
      2)
        action_check_installation
        pause_menu
        ;;
      3)
        action_check_tools
        pause_menu
        ;;
      4)
        if [[ "$LANG_CHOICE" == "en" ]]; then
          LANG_CHOICE="es"
        else
          LANG_CHOICE="en"
        fi
        ;;
      0|q|Q|exit)
        info "$(tr_msg "¡Hasta luego!" "Goodbye!")"
        exit 0
        ;;
      *)
        warn "$(tr_msg "Opción no válida." "Invalid option.")"
        ;;
    esac
  done
}

main() {
  detect_distro
  select_language

  if [[ -n "$ACTION" ]]; then
    case "$ACTION" in
      install) action_full_install ;;
      check)   action_check_installation ;;
      tools)   action_check_tools ;;
    esac
    exit 0
  fi

  if can_prompt; then
    interactive_menu
  else
    action_full_install
  fi
}

main
