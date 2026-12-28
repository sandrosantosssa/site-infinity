# Atualiza a branch atual, instala as dependencias e valida o build.
# Uso: .\scripts\preparar.ps1
. (Join-Path $PSScriptRoot 'comum.ps1')
Exigir @('git', 'node', $Npm)
Executar 'git' @('pull', '--ff-only')
Executar $Npm @('ci')
Executar $Npm @('run', 'build')
Write-Host 'Pronto. Para abrir o site localmente: npm run dev' -ForegroundColor Green
