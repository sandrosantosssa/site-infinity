# Valida o build, faz commit e envia a branch atual. Nunca envia direto para a main.
# Uso: .\scripts\enviar.ps1 -Mensagem "fix: descricao"
param([Parameter(Mandatory = $true)][string]$Mensagem)
. (Join-Path $PSScriptRoot 'comum.ps1')
Exigir @('git', 'node', $Npm)
$branch = (& git branch --show-current)
if (-not $branch) { throw 'Nenhuma branch ativa.' }
if ($branch -in @('main', 'master')) { throw 'Voce esta na branch de producao. Crie outra: git switch -c nome-da-branch' }
Executar $Npm @('run', 'build')
Executar 'git' @('add', '-A')
& git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
    Write-Host 'Nada novo para commit.' -ForegroundColor Yellow
} else {
    Executar 'git' @('status', '--short')
    Executar 'git' @('commit', '-m', $Mensagem)
}
Executar 'git' @('push', '-u', 'origin', $branch)
Write-Host "Branch enviada: $branch" -ForegroundColor Green
