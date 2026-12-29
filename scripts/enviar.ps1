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

# Barreira contra envio acidental de chaves e senhas.
$arquivos = @(& git -c core.quotepath=false diff --cached --name-only --diff-filter=d)
$suspeitos = @($arquivos | Where-Object {
    $_ -ne '.env.example' -and $_ -match '(^|/)(\.env|\.npmrc|id_rsa|id_ed25519|credentials|service-account)|\.(env|pem|key|pfx|p12)$'
})
$padrao = 're_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}|sb_secret_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY'
$suspeitos += @(& git grep --cached -l -I -E -e $padrao)
# O git grep nao le UTF-16 (padrao do '>' no PowerShell 5.1); Select-String le.
foreach ($a in $arquivos) {
    if ((Test-Path -LiteralPath $a -PathType Leaf) -and (Get-Item -LiteralPath $a).Length -lt 5MB -and
        (Select-String -LiteralPath $a -Pattern $padrao -CaseSensitive -Quiet)) { $suspeitos += $a }
}
if ($suspeitos.Count -gt 0) {
    & git reset --quiet
    throw "Possivel chave ou senha em: $(($suspeitos | Select-Object -Unique) -join ', '). Nada foi enviado."
}

& git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
    Write-Host 'Nada novo para commit.' -ForegroundColor Yellow
} else {
    Executar 'git' @('status', '--short')
    Executar 'git' @('commit', '-m', $Mensagem)
}
Executar 'git' @('push', '-u', 'origin', $branch)
Write-Host "Branch enviada: $branch" -ForegroundColor Green
