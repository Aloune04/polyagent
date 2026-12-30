# Installs what Polyagent needs on Windows, then a "Polyagent" shortcut (ADR-0066).
# Started by installer.cmd (double-click). Nothing needs administrator rights: Node and pnpm go
# to %LOCALAPPDATA%\Polyagent, Claude Code to %USERPROFILE%\.local\bin (its own installer).
# The file is UTF-8 with a BOM: Windows PowerShell 5.1 reads it as ANSI otherwise.
param(
  [switch]$Oui,
  [switch]$SansClaude,
  [switch]$SansRaccourci
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = Split-Path -Parent $PSScriptRoot
$HomePa = if ($env:POLYAGENT_INSTALL_HOME) { $env:POLYAGENT_INSTALL_HOME } else { Join-Path $env:LOCALAPPDATA 'Polyagent' }
$NodeMajor = 22

function Write-Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "   OK  $text" -ForegroundColor Green }
function Stop-Install($text) {
  Write-Host ''
  Write-Host "X  $text" -ForegroundColor Red
  exit 1
}
function Confirm-Step($question) {
  if ($Oui) { return $true }
  $reply = Read-Host "   $question [O/n]"
  return -not ($reply -match '^[nN]')
}
function Test-Command($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Get-NodeMajor {
  try { return [int](& node -p 'process.versions.node.split(".")[0]') } catch { return 0 }
}

Write-Host "Installation de Polyagent dans $Repo"

# --------------------------------------------------------------------------------------------
Write-Step '1/5 Outils de base'
if (-not (Test-Command 'git')) {
  Stop-Install 'git manque. Installez Git for Windows (https://git-scm.com/download/win), puis relancez.'
}
Write-Ok 'git'

# --------------------------------------------------------------------------------------------
Write-Step "2/5 Node.js $NodeMajor ou plus"
$NodeDir = Join-Path $HomePa 'node'
if (Test-Path (Join-Path $NodeDir 'node.exe')) {
  $env:PATH = "$NodeDir;$env:PATH"
  Write-Ok "Node $(node --version), déjà installé pour Polyagent"
} elseif ((Test-Command 'node') -and ((Get-NodeMajor) -ge $NodeMajor)) {
  Write-Ok "Node $(node --version) déjà sur ce PC"
} else {
  if (Test-Command 'node') { Write-Host "   Node $(node --version) est trop ancien." }
  $index = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
  $version = ($index | Where-Object { $_.version -like "v$NodeMajor.*" } | Select-Object -First 1).version
  if (-not $version) { Stop-Install 'Impossible de lire les versions de Node sur nodejs.org.' }
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  if (-not (Confirm-Step "Télécharger Node $version dans $NodeDir (rien d'autre n'est touché) ?")) {
    Stop-Install "Installez Node $NodeMajor ou plus (https://nodejs.org), puis relancez."
  }
  $tmp = Join-Path ([IO.Path]::GetTempPath()) "polyagent-node-$([guid]::NewGuid())"
  New-Item -ItemType Directory -Force $tmp | Out-Null
  $zip = Join-Path $tmp 'node.zip'
  Write-Host "   téléchargement de node-$version-win-$arch.zip…"
  Invoke-WebRequest "https://nodejs.org/dist/$version/node-$version-win-$arch.zip" -OutFile $zip -UseBasicParsing
  Expand-Archive $zip -DestinationPath $tmp
  New-Item -ItemType Directory -Force $HomePa | Out-Null
  Move-Item (Join-Path $tmp "node-$version-win-$arch") $NodeDir
  Remove-Item -Recurse -Force $tmp
  $env:PATH = "$NodeDir;$env:PATH"
  Write-Ok "Node $(node --version)"
}

# --------------------------------------------------------------------------------------------
Write-Step '3/5 pnpm et les dépendances'
$Bin = Join-Path $HomePa 'bin'
New-Item -ItemType Directory -Force $Bin | Out-Null
$env:PATH = "$Bin;$env:PATH"
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
& corepack enable --install-directory $Bin pnpm
if ($LASTEXITCODE -ne 0) { Stop-Install 'corepack n''a pas pu installer pnpm.' }
Write-Ok "pnpm $(pnpm --version)"
Push-Location $Repo
try {
  & pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { Stop-Install 'pnpm install a échoué (voir les lignes ci-dessus).' }
} finally { Pop-Location }
Write-Ok 'dépendances installées'

# --------------------------------------------------------------------------------------------
Write-Step '4/5 Claude Code (pour de vrais agents)'
$ClaudeExe = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
if ($SansClaude) {
  Write-Ok 'sauté (-SansClaude) ; les agents factices suffisent pour découvrir l''interface'
} elseif ((Test-Command 'claude') -or (Test-Path $ClaudeExe)) {
  Write-Ok 'Claude Code déjà installé'
} elseif (Confirm-Step 'Installer Claude Code (installateur officiel, https://claude.ai/install.ps1) ?') {
  & powershell -NoProfile -ExecutionPolicy Bypass -Command 'irm https://claude.ai/install.ps1 | iex'
  Write-Ok 'Claude Code installé. Pour vous connecter : tapez « claude » dans un terminal, une fois.'
} else {
  Write-Ok 'sauté ; les agents factices suffisent pour découvrir l''interface'
}

# --------------------------------------------------------------------------------------------
Write-Step '5/5 Raccourci « Polyagent »'
$Lancer = Join-Path $Repo 'scripts\lancer.cmd'
if ($SansRaccourci) {
  Write-Ok 'sauté (-SansRaccourci)'
} else {
  # An .ico holding the PNG as is (allowed since Windows Vista): no image library needed.
  $png = [IO.File]::ReadAllBytes((Join-Path $Repo 'packages\client\public\icone-192.png'))
  $ico = Join-Path $HomePa 'polyagent.ico'
  $stream = New-Object IO.MemoryStream
  $writer = New-Object IO.BinaryWriter($stream)
  $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]1)
  $writer.Write([byte]192); $writer.Write([byte]192); $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$png.Length); $writer.Write([uint32]22)
  $writer.Write($png)
  New-Item -ItemType Directory -Force $HomePa | Out-Null
  [IO.File]::WriteAllBytes($ico, $stream.ToArray())

  $shell = New-Object -ComObject WScript.Shell
  $places = @(
    [Environment]::GetFolderPath('Desktop'),
    [Environment]::GetFolderPath('Programs')
  )
  if ($env:POLYAGENT_RACCOURCI_DIR) { $places = @($env:POLYAGENT_RACCOURCI_DIR) }
  foreach ($place in $places) {
    $link = $shell.CreateShortcut((Join-Path $place 'Polyagent.lnk'))
    $link.TargetPath = $Lancer
    $link.WorkingDirectory = $Repo
    $link.IconLocation = $ico
    $link.Description = 'Plusieurs agents IA qui codent en parallèle'
    $link.Save()
    Write-Ok (Join-Path $place 'Polyagent.lnk')
  }
}

Write-Host ''
Write-Host 'Polyagent est installé.' -ForegroundColor Green
Write-Host 'Pour le lancer : le raccourci « Polyagent » du bureau ou du menu Démarrer.'
Write-Host 'La page s''ouvre sur l''écran d''accueil. Premier essai, sans dépenser de jetons :'
Write-Host '« Ouvrir un projet » › « Projet de démo », puis « + Nouvel agent » › un agent factice.'
if (-not $Oui -and (Confirm-Step 'Lancer Polyagent maintenant ?')) {
  Start-Process -FilePath $Lancer -WorkingDirectory $Repo
}
