# Feria-Proyecto — Viper / ViperIDS

Proyecto Feria de Ingeniería 2026 — **Ganaremos**

Plataforma de monitoreo de infraestructura TI, **Topología 3D interactiva (Three.js)**, inventario de activos, sondas de red en vivo, **Módulos y Herramientas Externas** (**Nmap · Nuclei · Prometheus + Blackbox**) y Asistente IA con roles (**Ejecutivo / Técnico TI**).

---

## Despliegue rápido

### 1. Docker Todo-en-Uno (Windows, Kali Linux, Ubuntu/Debian, macOS)
El `Dockerfile` multi-etapa compila automáticamente el frontend React y el backend Go dentro de la imagen (**no necesitas instalar Node.js ni Go** en el equipo) e incluye **Nmap** listo para usar (y soporte opcional para compilar Nuclei con `CEJJAS_DOCKER_NUCLEI=true` en `.env`):

```bash
git clone https://github.com/Emiya45026/Feria-Proyecto.git
cd Feria-Proyecto
cp .env.example .env   # Opcional: agrega tu API Key de IA
docker compose up -d --build
```

Abre `http://localhost:8090` (acceso por defecto: `admin@admin.com` / `admin`).

---

### 2. Instalador interactivo para Linux / Kali Linux (`scripts/install.sh`)

Al ejecutarlo te permite elegir **idioma (`Español` / `English`)** y muestra un menú interactivo con:
1. **Instalación completa** (Docker Todo-en-Uno o Nativo sin Docker)
2. **Comprobar instalación actual** (repo, `.env`, Docker, binarios, `systemd` y prueba HTTP en vivo)
3. **Comprobar herramientas complementarias** (`nmap`, `nuclei`, `prometheus`, `blackbox-exporter`, `snort`, `suricata`, `loki`, `crowdsec`)

- **Modo interactivo (recomendado):**
  ```bash
  chmod +x scripts/install.sh
  ./scripts/install.sh
  ```
- **Ejecución directa sin menú** (ejemplo Kali Linux sin Docker + herramientas + `systemd`):
  ```bash
  ./scripts/install.sh --lang es --action install --mode native --with-tools --systemd
  ./scripts/install.sh --lang es --action check
  ./scripts/install.sh --lang en --action tools
  ```
- **En una sola línea desde un equipo limpio:**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Emiya45026/Feria-Proyecto/main/scripts/install.sh | bash
  ```

---

### 3. Instalador interactivo para Windows (`scripts/install.ps1`)

Incluye el mismo asistente interactivo bilingüe (**Español / English**) con las opciones de instalación completa, comprobación de instalación y comprobación de herramientas complementarias:

- **Modo interactivo (recomendado):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
  ```
- **Atajos directos sin menú:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -Lang es -Action Install -Mode Docker
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -Lang es -Action Install -Mode Native -AutoInstallDeps
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -Lang es -Action Check
  powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -Lang en -Action Tools
  ```
