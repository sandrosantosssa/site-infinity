# Funcoes comuns. Textos sem acento para funcionar no Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

function Executar {
    param([string]$Programa, [string[]]$Argumentos)
    Write-Host "> $Programa $($Argumentos -join ' ')" -ForegroundColor Cyan
    & $Programa @Argumentos
    if ($LASTEXITCODE -ne 0) { throw "Falhou (codigo $LASTEXITCODE): $Programa $($Argumentos -join ' ')" }
}

function Exigir {
    param([string[]]$Programas)
    foreach ($p in $Programas) {
        if (-not (Get-Command $p -ErrorAction SilentlyContinue)) { throw "Programa nao encontrado: $p" }
    }
}

# No Windows, npm.cmd evita o bloqueio de npm.ps1 pela politica de execucao.
$Npm = if (Get-Command 'npm.cmd' -ErrorAction SilentlyContinue) { 'npm.cmd' } else { 'npm' }
