# Deploy Tax Database Schema to Supabase Spoke DB (Multi-Schema Architecture)
$ErrorActionPreference = "Stop"

# Load .env at repo root if present (without echoing secret values)
$envPath = Join-Path (Resolve-Path "$PSScriptRoot\..\..") ".env"
if (Test-Path $envPath) {
    Get-Content $envPath | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') {
            $k = $Matches[1]
            $v = $Matches[2].Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v)
            }
        }
    }
}

$spokeUrl = $env:CLOUDBAUD_SUPABASE_SPOKE_URL
$dbPassword = $env:CLOUDBAUD_SUPABASE_SPOKE_DB_PASSWORD
$projectRef = if ($spokeUrl -match 'https?://([a-z0-9-]+)\.supabase\.co') { $Matches[1] } else { $env:SUPABASE_PROJECT_REF }
$dbHost = if ($env:SUPABASE_POOLER_HOST) { $env:SUPABASE_POOLER_HOST } elseif ($projectRef) { "db.$projectRef.supabase.co" } else { "" }
$dbUser = if ($env:SUPABASE_POOLER_HOST -and $projectRef) { "postgres.$projectRef" } else { "postgres" }

if (-not $projectRef) {
    Write-Error "Missing CLOUDBAUD_SUPABASE_SPOKE_URL or SUPABASE_PROJECT_REF in .env"
    exit 1
}

$sqlFile = "src/data/tax_deploy_multi_schema.sql"
$secureFile = "secure_finance_api.sql"
$rpcFile = "src/data/tax_rpc_helpers.sql"
$popUserFunc = "src/data/populate_coa_func.sql"
$seedFile = "src/data/seed_2017_data.sql"

Write-Host "Deploying Complete Finance Stack ($projectRef)..." -ForegroundColor Cyan

$sql = Get-Content $sqlFile -Raw
$secureSql = Get-Content $secureFile -Raw
$rpcSql = Get-Content $rpcFile -Raw
$popUserSql = Get-Content $popUserFunc -Raw
$seedSql = Get-Content $seedFile -Raw

$combinedSql = $sql + "`n`n-- SECURITY`n" + $secureSql + "`n`n-- POPULATE FUNC`n" + $popUserSql + "`n`n-- RPC`n" + $rpcSql + "`n`n-- SEED`n" + $seedSql

$psqlPath = Get-Command psql -ErrorAction SilentlyContinue

if ($psqlPath -and $dbPassword) {
    Write-Host "Using psql to execute..." -ForegroundColor Green
    $env:PGPASSWORD = $dbPassword
    psql -h $dbHost -p 5432 -U $dbUser -d "postgres" -f $sqlFile
    psql -h $dbHost -p 5432 -U $dbUser -d "postgres" -f $secureFile
    psql -h $dbHost -p 5432 -U $dbUser -d "postgres" -f $popUserFunc
    psql -h $dbHost -p 5432 -U $dbUser -d "postgres" -f $rpcFile
    psql -h $dbHost -p 5432 -U $dbUser -d "postgres" -f $seedFile
    Write-Host "Schema and data deployed successfully!" -ForegroundColor Green
}
else {
    Write-Host "psql or DB password not configured. Copying SQL to clipboard and opening Supabase SQL Editor..." -ForegroundColor Yellow
    Set-Clipboard -Value $combinedSql
    Start-Process "https://supabase.com/dashboard/project/$projectRef/sql/new"
}
