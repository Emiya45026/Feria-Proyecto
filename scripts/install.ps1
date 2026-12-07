# ==============================================================================
# CEJJAS Monitor — Instalador y Asistente Interactivo para Windows (PowerShell 5.1 y 7+)
# Idiomas: Español / English
# Opciones: Instalación completa | Comprobar instalación | Herramientas complementarias
# ==============================================================================
[CmdletBinding()]
param(
    [ValidateSet("", "es", "en")]
    [string]$Lang = "",

    [ValidateSet("", "Install", "Check", "Tools")]
    [string]$Action = "",

    [ValidateSet("Auto", "Docker", "Native")]
    [string]$Mode = "Auto",

    [string]$InstallDir = (Join-Path $env:USERPROFILE "cejjas-monitor"),

    [int]$Port = 8090,

    [int]$EnginePort = 8091,

    [string]$RepoUrl = "https://github.com/Emiya45026/Feria-Proyecto.git",

    [switch]$AutoInstallDeps,

    [switch]$NoBrowser,

    [switch]$NoStart,

    [switch]$SkipShortcut,

    [switch]$Yes
)

$ErrorActionPreference = "Stop"

$script:LangChoice = if ($Lang) { $Lang.ToLowerInvariant() } else { "" }
$script:PortExplicit = $PSBoundParameters.ContainsKey("Port")
$script:ModeExplicit = $PSBoundParameters.ContainsKey("Mode")
$script:CliMode = $Mode
$script:CliAutoInstallDeps = [bool]$AutoInstallDeps
$script:CliNoBrowser = [bool]$NoBrowser
$script:CliSkipShortcut = [bool]$SkipShortcut
$script:IsNonInteractive = ($Action -ne "") -or [bool]$Yes

function T([string]$Es, [string]$En) {
    if ($script:LangChoice -eq "en") { return $En }
    return $Es
}

function Write-Info([string]$Msg) { Write-Host "[CEJJAS] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg)   { Write-Host "[  OK  ] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "[$(T 'AVISO ' 'WARN  ')] $Msg" -ForegroundColor Yellow }
function Write-Err([string]$Msg)  { Write-Host "[ERROR ] $Msg" -ForegroundColor Red }

function Invoke-Abort([string]$Msg) {
    Write-Err $Msg
    throw $Msg
}

function Test-CanPrompt {
    if ($Yes) { return $false }
    try {
        $cliArgs = [Environment]::GetCommandLineArgs()
        foreach ($a in $cliArgs) {
            if ($a -ieq "-NonInteractive" -or $a -ieq "-NonI") { return $false }
        }
        if ([Console]::IsInputRedirected) { return $false }
    } catch {
        return $false
    }
    return $true
}

function Read-UserInput([string]$Prompt, [string]$DefaultValue = "") {
    if (-not (Test-CanPrompt)) {
        return $DefaultValue
    }
    $val = Read-Host -Prompt $Prompt
    if ([string]::IsNullOrWhiteSpace($val)) {
        return $DefaultValue
    }
    return $val.Trim()
}

function Confirm-Yes([string]$Es, [string]$En, [bool]$DefaultYes = $true) {
    if ($Yes -or (-not (Test-CanPrompt))) {
        return $DefaultYes
    }
    $suffix = if ($script:LangChoice -eq "en") {
        if ($DefaultYes) { "[Y/n]" } else { "[y/N]" }
    } else {
        if ($DefaultYes) { "[S/n]" } else { "[s/N]" }
    }
    $ans = Read-Host -Prompt "$(T $Es $En) $suffix"
    if ([string]::IsNullOrWhiteSpace($ans)) {
        return $DefaultYes
    }
    return ($ans.Trim() -match "^[sSyY]")
}

function Wait-MenuReturn {
    if ((-not $script:IsNonInteractive) -and (Test-CanPrompt)) {
        Write-Host ""
        $null = Read-Host -Prompt (T "Presiona Enter para volver al menú..." "Press Enter to return to the menu...")
    }
}

function Test-CommandExists([string]$Name) {
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Find-BinaryPath([string[]]$CommandNames, [string[]]$FallbackPaths = @()) {
    foreach ($name in $CommandNames) {
        if (-not $name) { continue }
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) {
            if ($cmd.Source) { return $cmd.Source }
            if ($cmd.Path) { return $cmd.Path }
            return $name
        }
    }
    foreach ($p in $FallbackPaths) {
        if ($p -and (Test-Path $p)) {
            return $p
        }
    }
    return $null
}

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machinePath;$userPath"
}

function Test-DockerReady {
    if (-not (Test-CommandExists "docker")) {
        return $false
    }
    try {
        $null = & docker info --format "{{.ServerVersion}}" 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Get-LanIPv4 {
    try {
        $addr = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object {
                $_.IPAddress -notlike "127.*" -and
                $_.IPAddress -notlike "169.254.*" -and
                $_.InterfaceAlias -notmatch "vEthernet|WSL|Docker|Loopback"
            } |
            Select-Object -First 1 -ExpandProperty IPAddress
        if ($addr) { return $addr }
    } catch {
        # Fallback below
    }
    return "127.0.0.1"
}

function Find-ExistingRepoDirectory {
    # 1. Current working directory
    if ((Test-Path ".\docker-compose.yml") -and (Test-Path ".\application") -and (Test-Path ".\server\core_backend-server")) {
        return (Get-Location).Path
    }

    # 2. Parent of this script (when executed from scripts\install.ps1)
    if ($PSScriptRoot) {
        $candidate = Split-Path -Parent $PSScriptRoot
        if ((Test-Path (Join-Path $candidate "docker-compose.yml")) -and (Test-Path (Join-Path $candidate "application"))) {
            return $candidate
        }
    }

    # 3. Configured InstallDir
    if ((Test-Path (Join-Path $InstallDir "docker-compose.yml")) -and (Test-Path (Join-Path $InstallDir "application"))) {
        return $InstallDir
    }

    return $null
}

function Resolve-RepoDirectory {
    $existing = Find-ExistingRepoDirectory
    if ($existing) {
        Write-Ok "$(T 'Usando repositorio local en:' 'Using local repository at:') $existing"
        return $existing
    }

    if (-not (Test-CommandExists "git")) {
        if ($script:RunAutoInstallDeps -and (Test-CommandExists "winget")) {
            Write-Info (T "Instalando Git con winget..." "Installing Git via winget...")
            & winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
            Refresh-SessionPath
        }
        if (-not (Test-CommandExists "git")) {
            Invoke-Abort (T "Git no está instalado. Instálalo con: winget install Git.Git" "Git is not installed. Install it via: winget install Git.Git")
        }
    }

    if (Test-Path (Join-Path $InstallDir ".git")) {
        Write-Info "$(T 'Actualizando repositorio existente en' 'Updating existing repository in') $InstallDir..."
        Push-Location $InstallDir
        try {
            & git -c http.sslBackend=openssl pull --ff-only
            if ($LASTEXITCODE -ne 0) {
                Write-Warn (T "No se pudo actualizar con git pull; continuando con la copia local." "Could not run git pull; continuing with local copy.")
            }
        } finally {
            Pop-Location
        }
    } else {
        Write-Info "$(T 'Clonando CEJJAS Monitor en' 'Cloning CEJJAS Monitor into') $InstallDir..."
        & git -c http.sslBackend=openssl clone $RepoUrl $InstallDir
        if ($LASTEXITCODE -ne 0) {
            Invoke-Abort "$(T 'No se pudo clonar el repositorio' 'Failed to clone repository') $RepoUrl"
        }
    }

    return $InstallDir
}

function Ensure-EnvFile([string]$RootDir, [int]$ListenPort) {
    $envPath = Join-Path $RootDir ".env"
    $examplePath = Join-Path $RootDir ".env.example"
    if (-not (Test-Path $envPath) -and (Test-Path $examplePath)) {
        $content = Get-Content -Path $examplePath -Raw
        if ($ListenPort -ne 8090) {
            $content = $content -replace "(?m)^CEJJAS_PORT=.*$", "CEJJAS_PORT=$ListenPort"
        }
        Set-Content -Path $envPath -Value $content -Encoding UTF8
        Write-Ok (T "Archivo .env creado desde .env.example (edítalo para agregar tu API Key de IA)." "Created .env file from .env.example (edit it to add your AI API Key).")
    } else {
        Write-Ok (T "Archivo .env existente conservado." "Kept existing .env file.")
    }
}

function Get-ConfiguredPort([string]$RootDir) {
    if ($script:PortExplicit) {
        return $Port
    }
    if ($RootDir) {
        $envPath = Join-Path $RootDir ".env"
        if (Test-Path $envPath) {
            $match = Select-String -Path $envPath -Pattern "^CEJJAS_PORT=(\d+)" -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($match -and $match.Matches.Count -gt 0) {
                return [int]$match.Matches[0].Groups[1].Value
            }
        }
    }
    return $Port
}

function Test-HttpEndpoint([string]$Url, [int]$TimeoutSec = 2) {
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec -ErrorAction Stop
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300)
    } catch {
        return $false
    }
}

function Wait-CejjasHealth([int]$ListenPort, [int]$TimeoutSeconds = 45) {
    $healthUrl = "http://127.0.0.1:$ListenPort/api/cejjas/health"
    Write-Info "$(T 'Esperando respuesta de salud en' 'Waiting for health check at') $healthUrl ..."
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-HttpEndpoint -Url $healthUrl -TimeoutSec 2) {
            Write-Ok (T "CEJJAS Monitor está saludable y respondiendo." "CEJJAS Monitor is healthy and responding.")
            return $true
        }
        Start-Sleep -Seconds 1
    }
    Write-Warn (T "El servidor aún está iniciando; revisa los logs si demora más de lo esperado." "Server is still starting; inspect logs if it takes longer than expected.")
    return $false
}

function New-DesktopShortcut([string]$TargetExe, [string]$WorkingDir, [int]$ListenPort, [int]$EngPort) {
    if ($script:RunSkipShortcut) { return }
    try {
        $desktop = [Environment]::GetFolderPath("Desktop")
        if (-not $desktop) { return }
        $shortcutPath = Join-Path $desktop "CEJJAS Monitor.lnk"
        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut($shortcutPath)
        $shortcut.TargetPath = $TargetExe
        $shortcut.WorkingDirectory = $WorkingDir
        $shortcut.Arguments = "--http=0.0.0.0:$ListenPort --engine-port=$EngPort"
        $shortcut.Description = "CEJJAS Monitor - Plataforma de Monitoreo TI"
        $shortcut.Save()
        Write-Ok "$(T 'Acceso directo creado en el Escritorio:' 'Desktop shortcut created:') CEJJAS Monitor.lnk"
    } catch {
        Write-Warn "$(T 'No se pudo crear el acceso directo en el Escritorio:' 'Could not create Desktop shortcut:') $($_.Exception.Message)"
    }
}

function Deploy-DockerMode([string]$RootDir, [int]$ListenPort) {
    if (-not (Test-DockerReady)) {
        Invoke-Abort (T "Docker Desktop no está en ejecución. Ábrelo primero o elige modo Nativo." "Docker Desktop is not running. Start Docker Desktop first or choose Native mode.")
    }

    Ensure-EnvFile -RootDir $RootDir -ListenPort $ListenPort
    Write-Info (T "Construyendo e iniciando CEJJAS Monitor con Docker (imagen todo-en-uno, sin Node/Go locales)..." "Building and starting CEJJAS Monitor with Docker (all-in-one image, no local Node/Go)...")

    $prevPort = $env:CEJJAS_PORT
    $env:CEJJAS_PORT = "$ListenPort"
    Push-Location $RootDir
    try {
        & docker compose up -d --build
        if ($LASTEXITCODE -ne 0) {
            Invoke-Abort (T "Falló docker compose up -d --build (código $LASTEXITCODE)." "docker compose up -d --build failed (exit code $LASTEXITCODE).")
        }
    } finally {
        Pop-Location
        $env:CEJJAS_PORT = $prevPort
    }

    if (-not $NoStart) {
        $null = Wait-CejjasHealth -ListenPort $ListenPort -TimeoutSeconds 60
        if (-not $script:RunNoBrowser) {
            Start-Process "http://127.0.0.1:$ListenPort"
        }
    }

    $lanIp = Get-LanIPv4
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'CEJJAS Monitor desplegado con Docker en Windows' 'CEJJAS Monitor deployed with Docker on Windows')" -ForegroundColor Green
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'URL local' 'Local URL') : http://127.0.0.1:$ListenPort"
    Write-Host "  $(T 'URL red  ' 'LAN URL  ') : http://${lanIp}:$ListenPort"
    Write-Host "  $(T 'Acceso   ' 'Login    ') : admin@admin.com / admin (.env)"
    Write-Host "  Logs      : docker compose logs -f"
    Write-Host "  $(T 'Detener  ' 'Stop     ') : docker compose down"
    Write-Host ""
}

function Ensure-NativeWindowsDeps {
    $missing = @()
    if (-not (Test-CommandExists "node")) { $missing += "OpenJS.NodeJS.LTS" }
    if (-not (Test-CommandExists "go"))   { $missing += "GoLang.Go" }

    if ($missing.Count -eq 0) {
        Write-Ok (T "Dependencias nativas detectadas (node, npm, go)." "Native build dependencies detected (node, npm, go).")
        return
    }

    Write-Warn "$(T 'Faltan dependencias para modo nativo:' 'Missing dependencies for native mode:') $($missing -join ', ')"
    $shouldInstall = $script:RunAutoInstallDeps
    if ((-not $shouldInstall) -and (Test-CommandExists "winget") -and (Test-CanPrompt)) {
        $shouldInstall = Confirm-Yes "¿Instalar dependencias faltantes automáticamente con winget?" "Install missing dependencies automatically with winget?" $true
    }

    if ($shouldInstall -and (Test-CommandExists "winget")) {
        foreach ($pkg in $missing) {
            Write-Info "$(T 'Instalando' 'Installing') $pkg (winget)..."
            & winget install --id $pkg -e --source winget --accept-package-agreements --accept-source-agreements
        }
        Refresh-SessionPath
    }

    if ((-not (Test-CommandExists "node")) -or (-not (Test-CommandExists "go"))) {
        Write-Host ""
        Write-Host (T "Para instalar dependencias en Windows ejecuta:" "To install dependencies on Windows run:") -ForegroundColor Yellow
        Write-Host "  winget install OpenJS.NodeJS.LTS GoLang.Go" -ForegroundColor White
        Write-Host (T "O abre Docker Desktop y selecciona modo Docker." "Or start Docker Desktop and choose Docker mode.") -ForegroundColor Yellow
        Invoke-Abort (T "Faltan Node.js o Go para compilar en modo nativo." "Node.js or Go is missing for native compilation.")
    }
}

function Deploy-NativeMode([string]$RootDir, [int]$ListenPort, [int]$EngPort) {
    Ensure-NativeWindowsDeps
    Ensure-EnvFile -RootDir $RootDir -ListenPort $ListenPort

    $winDir = Join-Path $RootDir "dist\windows-amd64"
    $publicDir = Join-Path $winDir "pb_public"
    $dataDir = Join-Path $RootDir "pb_data"
    New-Item -ItemType Directory -Force -Path $winDir, $publicDir, $dataDir | Out-Null

    Write-Info (T "1/4 Compilando frontend React/Vite..." "1/4 Building React/Vite frontend...")
    Push-Location (Join-Path $RootDir "application")
    try {
        if (Test-Path "package-lock.json") {
            & npm ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) {
                & npm install --no-audit --no-fund
            }
        } else {
            & npm install --no-audit --no-fund
        }
        if ($LASTEXITCODE -ne 0) { Invoke-Abort (T "Falló la instalación de dependencias npm." "npm dependency installation failed.") }

        & npm run build
        if ($LASTEXITCODE -ne 0) { Invoke-Abort (T "Falló npm run build." "npm run build failed.") }
    } finally {
        Pop-Location
    }

    if (Test-Path $publicDir) {
        Remove-Item -Path $publicDir -Recurse -Force
    }
    Copy-Item -Path (Join-Path $RootDir "application\dist") -Destination $publicDir -Recurse -Force
    Write-Ok "$(T 'Frontend compilado en' 'Frontend built into') $publicDir."

    $prevToolchain = $env:GOTOOLCHAIN
    $prevCgo = $env:CGO_ENABLED
    $env:GOTOOLCHAIN = "auto"
    $env:CGO_ENABLED = "0"

    try {
        Write-Info (T "2/4 Compilando backend principal (cejjas-backend.exe)..." "2/4 Building main backend (cejjas-backend.exe)...")
        Push-Location (Join-Path $RootDir "server\core_backend-server")
        try {
            & go build -trimpath -ldflags="-s -w" -o (Join-Path $winDir "cejjas-backend.exe") ./cmd/cejjas
            if ($LASTEXITCODE -ne 0) { Invoke-Abort (T "Falló la compilación de cejjas-backend.exe." "Failed to build cejjas-backend.exe.") }
        } finally { Pop-Location }
        Write-Ok (T "cejjas-backend.exe compilado." "cejjas-backend.exe built.")

        Write-Info (T "3/4 Compilando motor de sondas (cejjas-engine.exe)..." "3/4 Building probe engine (cejjas-engine.exe)...")
        Push-Location (Join-Path $RootDir "server\service-operation")
        try {
            & go build -trimpath -ldflags="-s -w" -o (Join-Path $winDir "cejjas-engine.exe") .
            if ($LASTEXITCODE -ne 0) { Invoke-Abort (T "Falló la compilación de cejjas-engine.exe." "Failed to build cejjas-engine.exe.") }
        } finally { Pop-Location }
        Write-Ok (T "cejjas-engine.exe compilado." "cejjas-engine.exe built.")

        Write-Info (T "4/4 Compilando lanzador unificado (cejjas-monitor.exe)..." "4/4 Building unified launcher (cejjas-monitor.exe)...")
        Push-Location (Join-Path $RootDir "launcher")
        try {
            & go build -trimpath -ldflags="-s -w" -o (Join-Path $winDir "cejjas-monitor.exe") .
            if ($LASTEXITCODE -ne 0) { Invoke-Abort (T "Falló la compilación de cejjas-monitor.exe." "Failed to build cejjas-monitor.exe.") }
        } finally { Pop-Location }
        Write-Ok (T "cejjas-monitor.exe compilado." "cejjas-monitor.exe built.")
    } finally {
        $env:GOTOOLCHAIN = $prevToolchain
        $env:CGO_ENABLED = $prevCgo
    }

    $rootEnv = Join-Path $RootDir ".env"
    $portableEnv = Join-Path $winDir ".env"
    if ((Test-Path $rootEnv) -and (-not (Test-Path $portableEnv))) {
        Copy-Item -Path $rootEnv -Destination $portableEnv -Force
    }

    $launcherExe = Join-Path $winDir "cejjas-monitor.exe"
    New-DesktopShortcut -TargetExe $launcherExe -WorkingDir $winDir -ListenPort $ListenPort -EngPort $EngPort

    if (-not $NoStart) {
        Get-Process -Name "cejjas-monitor","cejjas-backend","cejjas-engine" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 500

        $launchArgs = @("--http=0.0.0.0:$ListenPort", "--engine-port=$EngPort")
        if ($script:RunNoBrowser) { $launchArgs += "--no-browser" }

        Write-Info "$(T 'Iniciando CEJJAS Monitor' 'Starting CEJJAS Monitor') ($launcherExe)..."
        Start-Process -FilePath $launcherExe -ArgumentList $launchArgs -WorkingDirectory $winDir -WindowStyle Minimized
        $null = Wait-CejjasHealth -ListenPort $ListenPort -TimeoutSeconds 45
    }

    $lanIp = Get-LanIPv4
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'CEJJAS Monitor instalado en modo nativo (Windows)' 'CEJJAS Monitor installed in native mode (Windows)')" -ForegroundColor Green
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'Ejecutable' 'Executable') : $launcherExe"
    Write-Host "  $(T 'URL local ' 'Local URL ') : http://127.0.0.1:$ListenPort"
    Write-Host "  $(T 'URL red   ' 'LAN URL   ') : http://${lanIp}:$ListenPort"
    Write-Host "  $(T 'Acceso    ' 'Login     ') : admin@admin.com / admin (.env)"
    Write-Host "  Logs       : $(Join-Path $winDir 'pb_data\logs\backend.log')"
    Write-Host ""
}

function Invoke-FullInstall {
    $runMode = $script:CliMode
    $runPort = $Port
    $script:RunAutoInstallDeps = $script:CliAutoInstallDeps
    $script:RunNoBrowser = $script:CliNoBrowser
    $script:RunSkipShortcut = $script:CliSkipShortcut

    $repoRoot = Resolve-RepoDirectory

    if ((-not $script:IsNonInteractive) -and (Test-CanPrompt)) {
        Write-Host ""
        Write-Host (T "--- Configuración de Instalación Completa ---" "--- Full Installation Setup ---") -ForegroundColor White

        if (-not $script:ModeExplicit) {
            $dockerReady = Test-DockerReady
            $nativeReady = (Test-CommandExists "node") -and (Test-CommandExists "go")
            $defaultOpt = if ($dockerReady) { "1" } elseif ($nativeReady) { "2" } else { "1" }

            $dockerHint = if ($dockerReady) {
                T "(Docker listo)" "(Docker ready)"
            } elseif (Test-CommandExists "docker") {
                T "(Docker instalado pero detenido)" "(Docker installed but stopped)"
            } else {
                T "(Docker no instalado)" "(Docker not installed)"
            }
            $nativeHint = if ($nativeReady) {
                T "(Node + Go detectados)" "(Node + Go detected)"
            } else {
                T "(Sin Docker - requiere Node.js y Go)" "(No Docker - requires Node.js & Go)"
            }

            Write-Host "  1) Docker $(T 'Todo-en-Uno (sin Node/Go locales)' 'All-in-One (no local Node/Go)') $dockerHint"
            Write-Host "  2) $(T 'Nativo sin Docker (ejecutable portable .exe)' 'Native without Docker (portable .exe)') $nativeHint"
            $mChoice = Read-UserInput -Prompt "$(T 'Elige modo de despliegue' 'Choose deployment mode') [$defaultOpt]" -DefaultValue $defaultOpt
            $runMode = if ($mChoice -eq "1") { "Docker" } else { "Native" }
        }

        $portIn = Read-UserInput -Prompt "$(T 'Puerto web/API para CEJJAS Monitor' 'Web/API port for CEJJAS Monitor') [$runPort]" -DefaultValue "$runPort"
        if ($portIn -match "^\d+$") {
            $runPort = [int]$portIn
        }

        if ($runMode -eq "Native") {
            if (-not $script:RunSkipShortcut) {
                $createSc = Confirm-Yes "¿Crear acceso directo en el Escritorio (CEJJAS Monitor.lnk)?" "Create Desktop shortcut (CEJJAS Monitor.lnk)?" $true
                if (-not $createSc) { $script:RunSkipShortcut = $true }
            }
        }
        if ((-not $NoStart) -and (-not $script:RunNoBrowser)) {
            $openBr = Confirm-Yes "¿Abrir automáticamente en el navegador al finalizar?" "Open automatically in browser when finished?" $true
            if (-not $openBr) { $script:RunNoBrowser = $true }
        }
    } elseif ($runMode -eq "Auto") {
        if (Test-DockerReady) {
            $runMode = "Docker"
        } elseif ((Test-CommandExists "node") -and (Test-CommandExists "go")) {
            $runMode = "Native"
        } elseif (Test-CommandExists "docker") {
            Invoke-Abort (T "Docker está instalado pero Docker Desktop no está corriendo. Ábrelo o usa -Mode Native." "Docker is installed but Docker Desktop is not running. Start it or pass -Mode Native.")
        } else {
            $runMode = "Native"
        }
        Write-Info "$(T 'Modo seleccionado automáticamente:' 'Auto-selected mode:') $runMode"
    }

    if ($runMode -eq "Docker") {
        Deploy-DockerMode -RootDir $repoRoot -ListenPort $runPort
    } else {
        Deploy-NativeMode -RootDir $repoRoot -ListenPort $runPort -EngPort $EnginePort
    }
}

function Invoke-CheckInstallation {
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'Comprobación de Instalación — CEJJAS Monitor' 'Installation Check — CEJJAS Monitor')" -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor White
    $arch = if ($env:PROCESSOR_ARCHITECTURE) { $env:PROCESSOR_ARCHITECTURE } else { "AMD64" }
    Write-Host "  $(T 'Sistema   ' 'System    ') : Windows ($arch) / PowerShell $($PSVersionTable.PSVersion)"

    # 1. Repository & .env
    $repoRoot = Find-ExistingRepoDirectory
    if ($repoRoot) {
        Write-Ok "$(T 'Repositorio encontrado en:' 'Repository found at:') $repoRoot"
    } else {
        Write-Warn "$(T 'Repositorio no encontrado todavía en:' 'Repository not found yet at:') $InstallDir"
    }

    $envDir = if ($repoRoot) { $repoRoot } else { $InstallDir }
    $envPath = Join-Path $envDir ".env"
    if (Test-Path $envPath) {
        Write-Ok (T "Archivo .env presente" ".env file present")
        $hasKey = Select-String -Path $envPath -Pattern "^(DEEPSEEK_API_KEY|AI_API_KEY)=.+" -Quiet -ErrorAction SilentlyContinue
        if ($hasKey) {
            Write-Ok (T "API Key de IA configurada en .env (modo IA en vivo)" "AI API Key configured in .env (live AI mode)")
        } else {
            Write-Warn (T "Sin API Key en .env (el Chat IA operará en modo heurístico local)" "No AI API Key in .env (AI Chat will use local heuristic mode)")
        }
    } else {
        Write-Warn (T "Archivo .env no existe aún (se crea desde .env.example al instalar)" ".env file missing (created from .env.example on install)")
    }

    # 2. Docker status
    Write-Host ""
    Write-Info (T "Estado de Docker:" "Docker status:")
    if (Test-CommandExists "docker") {
        if (Test-DockerReady) {
            $dVer = (& docker --version 2>$null | Select-Object -First 1)
            Write-Ok "$(T 'Docker Desktop activo' 'Docker Desktop running') ($dVer)"
            $containers = & docker ps --filter "name=cejjas" --format "  - {{.Names}}: {{.Status}}" 2>$null
            if ($containers) {
                $containers | ForEach-Object { Write-Host $_ -ForegroundColor Green }
            } else {
                Write-Warn (T "No hay contenedores cejjas-* en ejecución." "No cejjas-* containers currently running.")
            }
        } else {
            Write-Warn (T "Docker está instalado pero Docker Desktop está detenido." "Docker is installed but Docker Desktop is stopped.")
        }
    } else {
        Write-Host "  [ ] $(T 'Docker no instalado (opcional en modo nativo)' 'Docker not installed (optional in native mode)')" -ForegroundColor DarkGray
    }

    # 3. Native binaries & processes
    Write-Host ""
    Write-Info (T "Estado de binarios nativos (dist\windows-amd64):" "Native binaries status (dist\windows-amd64):")
    $winDir = Join-Path $envDir "dist\windows-amd64"
    $nativeReady = $true
    foreach ($rel in @("cejjas-monitor.exe", "cejjas-backend.exe", "cejjas-engine.exe", "pb_public\index.html")) {
        $full = Join-Path $winDir $rel
        if (Test-Path $full) {
            Write-Host "  [OK] dist\windows-amd64\$rel" -ForegroundColor Green
        } else {
            Write-Host "  [ ]  dist\windows-amd64\$rel ($(T 'no compilado' 'not built'))" -ForegroundColor Yellow
            $nativeReady = $false
        }
    }

    $runningProcs = Get-Process -Name "cejjas-monitor","cejjas-backend","cejjas-engine" -ErrorAction SilentlyContinue
    if ($runningProcs) {
        $names = ($runningProcs | Select-Object -ExpandProperty ProcessName -Unique) -join ", "
        Write-Ok "$(T 'Procesos nativos activos:' 'Active native processes:') $names"
    }

    # 4. Live HTTP health check
    $checkPort = Get-ConfiguredPort -RootDir $repoRoot
    $healthUrl = "http://127.0.0.1:$checkPort/api/cejjas/health"
    Write-Host ""
    Write-Info "$(T 'Prueba de conectividad en vivo' 'Live HTTP health probe') ($healthUrl):"

    $healthObj = $null
    $isUp = $false
    try {
        $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
        if ($resp.StatusCode -eq 200) {
            $isUp = $true
            try { $healthObj = $resp.Content | ConvertFrom-Json } catch { }
        }
    } catch {
        $isUp = $false
    }

    $lanIp = Get-LanIPv4
    if ($isUp) {
        Write-Ok (T "CEJJAS Monitor RESPONDE correctamente" "CEJJAS Monitor is UP and responding")
        if ($healthObj -and ($healthObj.engine_online -eq $true)) {
            Write-Ok (T "Motor de sondas (cejjas-engine): EN LÍNEA" "Probe engine (cejjas-engine): ONLINE")
        } else {
            Write-Warn (T "Motor de sondas (cejjas-engine): SIN RESPUESTA" "Probe engine (cejjas-engine): OFFLINE")
        }
        Write-Host "  $(T 'URL local' 'Local URL') : http://127.0.0.1:$checkPort"
        Write-Host "  $(T 'URL red  ' 'LAN URL  ') : http://${lanIp}:$checkPort"
    } else {
        Write-Err "$(T 'CEJJAS Monitor no responde en el puerto' 'CEJJAS Monitor is not responding on port') $checkPort."
        if ($nativeReady) {
            Write-Host "  -> $(T 'Binarios compilados encontrados. Inícialo con:' 'Compiled binaries found. Start with:') $(Join-Path $winDir 'cejjas-monitor.exe')" -ForegroundColor DarkGray
        } else {
            Write-Host "  -> $(T 'Ejecuta la opción 1 (Instalación completa) para instalar y arrancar.' 'Run option 1 (Full Installation) to install and start.')" -ForegroundColor DarkGray
        }
    }
}

function Test-ToolRow {
    param(
        [string]$DisplayName,
        [string[]]$CommandNames,
        [string[]]$FallbackPaths = @(),
        [string[]]$VersionArgs = @(),
        [string]$HealthUrl = "",
        [string]$DescEs,
        [string]$DescEn
    )

    $found = $false
    $details = @()

    $binPath = Find-BinaryPath -CommandNames $CommandNames -FallbackPaths $FallbackPaths
    if ($binPath) {
        $found = $true
        $verLine = ""
        if ($VersionArgs.Count -gt 0) {
            try {
                $out = & $binPath @VersionArgs 2>&1 | Select-Object -First 1
                if ($out) {
                    $verLine = ("$out").Trim()
                    if ($verLine.Length -gt 54) { $verLine = $verLine.Substring(0, 54) }
                }
            } catch { }
        }
        if ($verLine) {
            $details += "$binPath - $verLine"
        } else {
            $details += "$binPath"
        }
    }

    if ($HealthUrl -and (Test-HttpEndpoint -Url $HealthUrl -TimeoutSec 2)) {
        $found = $true
        $details += "HTTP OK ($HealthUrl)"
    }

    $desc = T $DescEs $DescEn
    if ($found) {
        Write-Host "  [OK] $DisplayName - $desc" -ForegroundColor Green
        Write-Host "       $($details -join ' | ')" -ForegroundColor DarkGray
        return $true
    } else {
        Write-Host "  [ ]  $DisplayName - $desc [$(T 'No detectado' 'Not detected')]" -ForegroundColor Yellow
        return $false
    }
}

function Invoke-CheckTools {
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  $(T 'Comprobación de Herramientas Complementarias' 'Complementary Tools Check')" -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor White
    $arch = if ($env:PROCESSOR_ARCHITECTURE) { $env:PROCESSOR_ARCHITECTURE } else { "AMD64" }
    Write-Host "  $(T 'Entorno' 'Environment') : Windows ($arch)"
    Write-Host ""

    $coreOk = 0
    $coreTotal = 4
    $missingWinget = @()

    Write-Host (T "Bloque 1 — Directas (sin token de sensor, multiplataforma):" "Tier 1 — Direct (zero sensor token, cross-platform):") -ForegroundColor White

    $hasNmap = Test-ToolRow -DisplayName "Nmap" -CommandNames @("nmap") `
        -FallbackPaths @("C:\Program Files (x86)\Nmap\nmap.exe", "C:\Program Files\Nmap\nmap.exe") `
        -VersionArgs @("--version") `
        -DescEs "Puertos y servicios abiertos" -DescEn "Open ports & service discovery"
    if ($hasNmap) { $coreOk++ } else { $missingWinget += "Insecure.Nmap" }

    $hasNuclei = Test-ToolRow -DisplayName "Nuclei" -CommandNames @("nuclei") `
        -VersionArgs @("-version") `
        -DescEs "Vulnerabilidades, TLS y cabeceras" -DescEn "Vulnerabilities, TLS & headers"
    if ($hasNuclei) { $coreOk++ } else { $missingWinget += "ProjectDiscovery.Nuclei" }

    $hasProm = Test-ToolRow -DisplayName "Prometheus" -CommandNames @("prometheus") `
        -VersionArgs @("--version") -HealthUrl "http://127.0.0.1:9090/-/healthy" `
        -DescEs "Métricas históricas y contraste" -DescEn "Time-series metrics & cross-check"
    if ($hasProm) { $coreOk++ }

    $hasBlackbox = Test-ToolRow -DisplayName "Blackbox Exporter" -CommandNames @("blackbox_exporter", "prometheus-blackbox-exporter") `
        -VersionArgs @("--version") -HealthUrl "http://127.0.0.1:9115/-/healthy" `
        -DescEs "Sondas HTTP/TCP/ICMP/SSL para Prometheus" -DescEn "HTTP/TCP/ICMP/SSL prober for Prometheus"
    if ($hasBlackbox) { $coreOk++ }

    Write-Host ""
    Write-Host (T "Bloque 2 — Opcionales de Seguridad / Logs (Linux / Servidores):" "Tier 2 — Optional Security & Logs (Linux / Servers):") -ForegroundColor White

    $null = Test-ToolRow -DisplayName "Snort 3" -CommandNames @("snort") `
        -FallbackPaths @("C:\Snort\bin\snort.exe") `
        -DescEs "IDS de red por firmas (alert_json)" -DescEn "Signature-based network IDS (alert_json)"

    $null = Test-ToolRow -DisplayName "Suricata" -CommandNames @("suricata") `
        -FallbackPaths @("C:\Program Files\Suricata\suricata.exe") `
        -VersionArgs @("-V") `
        -DescEs "IDS/NSM moderno (eve.json: DNS/TLS/flujos)" -DescEn "Modern IDS/NSM (eve.json: DNS/TLS/flows)"

    $null = Test-ToolRow -DisplayName "Grafana Loki" -CommandNames @("loki") `
        -VersionArgs @("--version") -HealthUrl "http://127.0.0.1:3100/ready" `
        -DescEs "Logs centralizados de servicios" -DescEn "Centralized application/service logs"

    $null = Test-ToolRow -DisplayName "CrowdSec" -CommandNames @("cscli") `
        -VersionArgs @("version") `
        -DescEs "Protección ligera contra fuerza bruta" -DescEn "Lightweight brute-force protection"

    Write-Host ""
    Write-Info "$(T 'Resumen Bloque 1:' 'Tier 1 Summary:') $coreOk/$coreTotal $(T 'herramientas listas.' 'tools ready.')"

    if ($missingWinget.Count -gt 0) {
        Write-Host ""
        Write-Host (T "Comandos rápidos en Windows (winget):" "Quick install commands on Windows (winget):") -ForegroundColor DarkGray
        foreach ($pkg in $missingWinget) {
            Write-Host "  winget install -e --id $pkg" -ForegroundColor White
        }

        if ((Test-CommandExists "winget") -and (-not $script:IsNonInteractive) -and (Test-CanPrompt)) {
            Write-Host ""
            if (Confirm-Yes "¿Deseas instalar ahora con winget las herramientas faltantes ($($missingWinget -join ', '))?" "Install missing tools now via winget ($($missingWinget -join ', '))?" $false) {
                foreach ($pkg in $missingWinget) {
                    Write-Info "$(T 'Instalando' 'Installing') $pkg..."
                    & winget install --id $pkg -e --source winget --accept-package-agreements --accept-source-agreements
                }
                Refresh-SessionPath
                Write-Ok (T "Instalación de herramientas finalizada." "Tools installation finished.")
            }
        }
    }
}

function Select-Language {
    if ($script:LangChoice) {
        return
    }
    if (-not (Test-CanPrompt)) {
        $script:LangChoice = "es"
        return
    }

    Write-Host ""
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  CEJJAS Monitor - Instalador / Installer (Windows)" -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor White
    Write-Host "  1) Español"
    Write-Host "  2) English"
    Write-Host ""

    $choice = Read-UserInput -Prompt "Selecciona idioma / Select language [1]" -DefaultValue "1"
    if ($choice -match "^(2|en|english)$") {
        $script:LangChoice = "en"
    } else {
        $script:LangChoice = "es"
    }
}

function Start-InteractiveMenu {
    while ($true) {
        Write-Host ""
        Write-Host "====================================================" -ForegroundColor White
        Write-Host "  CEJJAS Monitor - $(T 'Menú Principal' 'Main Menu')" -ForegroundColor Cyan
        Write-Host "  Windows / PowerShell $($PSVersionTable.PSVersion)" -ForegroundColor DarkGray
        Write-Host "====================================================" -ForegroundColor White
        Write-Host "  1) $(T 'Instalación completa (Docker o Nativo)' 'Full installation (Docker or Native)')"
        Write-Host "  2) $(T 'Comprobar instalación actual' 'Check current installation')"
        Write-Host "  3) $(T 'Comprobar herramientas complementarias' 'Check complementary tools')"
        Write-Host "  4) $(T 'Cambiar idioma (Español / English)' 'Switch language (Español / English)')"
        Write-Host "  0) $(T 'Salir' 'Exit')"
        Write-Host ""

        $opt = Read-UserInput -Prompt "$(T 'Elige una opción' 'Choose an option') [1]" -DefaultValue "1"
        switch -Regex ($opt) {
            "^1$" {
                try {
                    Invoke-FullInstall
                } catch {
                    Write-Warn (T "La instalación se detuvo debido al error anterior." "Installation stopped due to the error above.")
                }
                Wait-MenuReturn
            }
            "^2$" {
                Invoke-CheckInstallation
                Wait-MenuReturn
            }
            "^3$" {
                Invoke-CheckTools
                Wait-MenuReturn
            }
            "^4$" {
                if ($script:LangChoice -eq "en") {
                    $script:LangChoice = "es"
                } else {
                    $script:LangChoice = "en"
                }
            }
            "^(0|q|exit)$" {
                Write-Info (T "¡Hasta luego!" "Goodbye!")
                return
            }
            default {
                Write-Warn (T "Opción no válida." "Invalid option.")
            }
        }
    }
}

# --- Main Entrypoint ---
Select-Language

if ($Action) {
    try {
        switch ($Action) {
            "Install" { Invoke-FullInstall }
            "Check"   { Invoke-CheckInstallation }
            "Tools"   { Invoke-CheckTools }
        }
    } catch {
        exit 1
    }
    exit 0
}

if ((-not $Yes) -and (Test-CanPrompt)) {
    Start-InteractiveMenu
} else {
    try {
        Invoke-FullInstall
    } catch {
        exit 1
    }
}
