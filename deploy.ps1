<#
.SYNOPSIS
  One-command LearnifyX deploy of the CURRENT branch (not master): push the branch and wait for the GitHub
  Actions run "tests" on that commit, then TiDB backup + migration + tasks, fast-forward and push master,
  wait for Render, live checks.

.DESCRIPTION
  .\deploy.ps1           real deploy to TiDB + Render (asks the TiDB password; one "Continue? (y/n)" before the push)
  .\deploy.ps1 -DryRun   the same steps (all migrations too) against the LOCAL database with TiDB's sql_mode; no tags, no push,
                         no GitHub Actions wait, no Render wait, no live checks (each is said clearly)

  Deploys whatever branch is checked out (e.g. test-suite); refuses master and a detached HEAD.
  Step 0b (real run only, before any database or Render change): git push origin <branch>, then waits for
  the GitHub Actions workflow "tests" on that exact commit: with the gh CLI (gh auth status, gh run watch)
  if it is installed and signed in, otherwise it prints the Actions URL and asks "Is the run green? (y/n)".
  Red or cancelled = stop, print the failing jobs/tests, change nothing.
  If anything fails after master is pushed, Render's rollback steps are printed with the commit that was
  live before this deploy (origin/master at the start).
  .\deploy.ps1 -CheckOnly  step 0 exactly as the real run does it (deploy.local.json prompts/save, TiDB
                         connection check, all migration files there, git fetch origin), then stops: changes
                         nothing, pushes nothing. It does not run the migrations and does not say what they would do

  Stops at the first failure and says what failed and what state things are in.
  Secrets: the TiDB password and the teacher password are read hidden, passed to child processes only in
  the process environment, never printed, logged, written to a file or put on a command line, and
  cleared at the end. TiDB host/port/user and the Render URLs are kept in deploy.local.json (gitignored).
  Log of every step (no secrets): deploy_logs\deploy_<timestamp>.log (gitignored).
#>
[CmdletBinding()]
param([switch]$DryRun, [switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

$Root = $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$Branch = $null                 # the checked-out branch, read in step 0
$ExpectedRollback = '8df1c4f'   # what origin/master (= live on Render) was when this script was last updated
$Workflow = 'tests.yml'         # .github/workflows/tests.yml, name: tests
$Migration = Join-Path $Root 'database\migrations\tidb_29_logic_fixes.sql'
$BeginnerMigration = Join-Path $Root 'database\migrations\tidb_30_beginner_access.sql'   # Phase 1C: six nullable columns
$OrderMigration = Join-Path $Root 'database\migrations\tidb_31_answer_order.sql'   # Phase 1C: two nullable columns
$EventMigration = Join-Path $Root 'database\migrations\tidb_32_mission_event_id.sql'   # Phase 6: one nullable column and its unique index
$LocalConfig = Join-Path $Root 'deploy.local.json'
$TidbSqlMode = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION'
$SecretVars = @('DB_PASSWORD', 'SMOKE_ADMIN_EMAIL', 'SMOKE_ADMIN_PASSWORD')
$DbVars = @('DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'DB_SSL', 'DB_SSL_CA', 'DB_SESSION_SQL_MODE')

$LogDir = Join-Path $Root 'deploy_logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = Join-Path $LogDir ('deploy_{0}{1}.log' -f $Stamp, $(if ($DryRun) { '_dryrun' } elseif ($CheckOnly) { '_checkonly' } else { '' }))
$Utf8 = New-Object System.Text.UTF8Encoding($false)
$PrevOutputEncoding = [Console]::OutputEncoding
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# What has happened so far, for the failure message.
$State = [ordered]@{}
$RollbackTo = $null
$NotRebuilt = @()                # services Render had no reason to rebuild (step 6)
$backupDir = $null
$script:CurrentStep = 'start'

function Write-Log {
  param([string]$Message = '', [string]$Color = '')
  $line = '{0} {1}' -f (Get-Date -Format 'HH:mm:ss'), $Message
  [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", $Utf8)
  if ($Color) { Write-Host $line -ForegroundColor $Color } else { Write-Host $line }
}
function Start-Step([string]$Number, [string]$Title) {
  $script:CurrentStep = "$Number ($Title)"
  Write-Log ''
  Write-Log ("=== Step {0}: {1}" -f $Number, $Title) 'Cyan'
}
function Stop-Deploy([string]$What) { throw (New-Object System.Exception ("DEPLOYFAIL|" + $What)) }
function Set-State([string]$Key, [string]$Value) { $State[$Key] = $Value; Write-Log ("  state: {0} = {1}" -f $Key, $Value) }

# Runs a program, logs every output line, returns @{ Code; Text }. No secret is ever an argument.
function Invoke-Logged {
  param([string]$Exe, [string[]]$Arguments, [string]$Dir = $Root)
  Write-Log ("  > {0} {1}" -f $Exe, ($Arguments -join ' '))
  $lines = New-Object System.Collections.Generic.List[string]
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'   # Windows PowerShell turns a native program's stderr into errors
  Push-Location $Dir
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { $l = "$_"; $lines.Add($l); Write-Log ("  | " + $l) }
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
    $ErrorActionPreference = $old
  }
  return @{ Code = $code; Text = ($lines -join "`n") }
}
function Get-Git([string[]]$Arguments) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & git -C $Root @Arguments 2>$null; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  return @{ Code = $code; Out = (($out | ForEach-Object { "$_" }) -join "`n").Trim() }
}
# Render rebuilds a service only when something in its folder (rootDir in render.yaml) changed. A service that still
# reports an older commit is up to date when that folder is the same in both commits: git gives a folder with the same
# content the same tree id. An unknown commit or folder, or any git error, is "not up to date", so the wait goes on.
function Get-ServiceFolder([string]$Name) {
  $in = $false
  foreach ($l in (Get-Content -Path (Join-Path $Root 'render.yaml'))) {
    if ($l -match '^\s*-\s*type:') { $in = $false }
    if ($l -match '^\s*name:\s*(\S+)') { $in = ($Matches[1] -eq $Name) }
    if ($in -and $l -match '^\s*rootDir:\s*(\S+)') { return $Matches[1].Trim('/') }
  }
  return ''
}
function Test-FolderUnchanged([string]$Old, [string]$New, [string]$Folder) {
  if (-not $Folder -or $Old -notmatch '^[0-9a-f]{7,40}$') { return $false }
  $a = Get-Git @('rev-parse', '-q', '--verify', "${Old}:$Folder")
  $b = Get-Git @('rev-parse', '-q', '--verify', "${New}:$Folder")
  return ($a.Code -eq 0 -and $b.Code -eq 0 -and $a.Out -ne '' -and $a.Out -eq $b.Out)
}
# Prompts read the console; when input is piped (automation), they read the next line of it instead.
function Read-Answer([string]$Prompt) {
  if ([Console]::IsInputRedirected) { Write-Host "${Prompt}: " -NoNewline; $a = [Console]::In.ReadLine(); Write-Host ''; return "$a" }
  return (Read-Host -Prompt $Prompt)
}
function Read-Secret([string]$Prompt) {
  if ([Console]::IsInputRedirected) { Write-Host "${Prompt}: " -NoNewline; $a = [Console]::In.ReadLine(); Write-Host ''; return "$a" }   # never echoed
  $sec = Read-Host -Prompt $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $sec.Dispose() }
}
# StrictMode-safe property reads (a missing property is $null, never an error).
function Test-Prop($Obj, [string]$Name) {
  return ($null -ne $Obj -and $Obj -is [System.Management.Automation.PSCustomObject] -and $null -ne $Obj.PSObject.Properties[$Name])
}
function Get-Prop($Obj, [string]$Name) {
  if (Test-Prop $Obj $Name) { return $Obj.PSObject.Properties[$Name].Value }
  return $null
}
function Clear-Secrets { foreach ($v in $SecretVars) { Remove-Item -Path "Env:$v" -ErrorAction SilentlyContinue } }
# Live checks: a SKIP line (device lock is off in the admin settings) is a pass, not a failure; the
# scripts still end with "ALL PASSED (N skipped: ...)". Returns how many steps were skipped.
function Get-Skips([string]$Text) {
  $sk = @($Text -split "`n" | Where-Object { $_ -match '\bSKIP\s+device lock is off' })
  foreach ($l in $sk) { Write-Log ("  skipped (counts as pass): " + ($l -replace '^\s*\d\d:\d\d\s+', '')) 'Yellow' }
  return $sk.Count
}
function Get-Json([string]$Url) {
  try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 70 -Headers @{ 'Cache-Control' = 'no-cache' }
    return ($r.Content | ConvertFrom-Json)
  } catch { return $null }
}

# ---------- settings (deploy.local.json: not secret) ----------
function Get-Settings {
  $s = $null
  if (Test-Path $LocalConfig) {
    try { $s = Get-Content -Raw -Path $LocalConfig | ConvertFrom-Json } catch { Stop-Deploy "deploy.local.json is not valid JSON ($($_.Exception.Message)). Fix or delete it." }
  }
  if ($DryRun) { return $s }
  $changed = $false
  if ($s -isnot [System.Management.Automation.PSCustomObject]) { $s = [PSCustomObject]@{}; $changed = $true }
  # Render's default URLs come from the service names in render.yaml.
  $names = @(Select-String -Path (Join-Path $Root 'render.yaml') -Pattern '^\s*name:\s*(learnifyx-\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value })
  $defaults = [ordered]@{
    tidb_host = ''; tidb_port = '4000'; tidb_user = ''
    api_url = 'https://' + ($names | Where-Object { $_ -like '*-api' } | Select-Object -First 1) + '.onrender.com'
    ml_url = 'https://' + ($names | Where-Object { $_ -like '*-ml' } | Select-Object -First 1) + '.onrender.com'
    web_url = 'https://' + ($names | Where-Object { $_ -like '*-web' } | Select-Object -First 1) + '.onrender.com'
  }
  foreach ($k in $defaults.Keys) {
    if (-not "$(Get-Prop $s $k)".Trim()) {
      $d = $defaults[$k]
      $hint = if ($d) { " (Enter = $d)" } else { '' }
      $v = (Read-Answer "First run: $k$hint").Trim()
      if (-not $v) { $v = $d }
      if (-not $v) { Stop-Deploy "$k is required (saved in deploy.local.json once entered)" }
      $s | Add-Member -NotePropertyName $k -NotePropertyValue $v -Force
      $changed = $true
    }
  }
  if ($changed) {
    [System.IO.File]::WriteAllText($LocalConfig, ($s | ConvertTo-Json), $Utf8)
    Write-Log "  saved TiDB host/port/user and the Render URLs to deploy.local.json (no password)"
  }
  return $s
}

$failure = $null
$exitCode = 0
try {
  if ($DryRun -and $CheckOnly) { Stop-Deploy 'use -DryRun or -CheckOnly, not both' }
  Write-Log ("LearnifyX deploy {0} - log {1}" -f $(if ($DryRun) { 'DRY RUN (local database, nothing pushed)' } elseif ($CheckOnly) { 'CHECK ONLY (step 0 of the real run, then stop)' } else { 'REAL (TiDB + Render)' }), $LogFile) 'Green'
  Push-Location $Root

  # ---------------- 0. checks ----------------
  Start-Step '0' 'Checks'
  $cur = (Get-Git @('branch', '--show-current')).Out
  if (-not $cur) { Stop-Deploy 'HEAD is detached. Switch to the branch you want to deploy (git switch <branch>).' }
  if ($cur -eq 'master') { Stop-Deploy 'the current branch is master. Deploy from the feature branch (e.g. git switch test-suite); this script never pushes master directly.' }
  $Branch = $cur
  Write-Log "  ok   deploying branch $Branch"
  $dirty = (Get-Git @('status', '--porcelain', '--untracked-files=no')).Out
  if ($dirty) { Stop-Deploy "the working tree has uncommitted changes:`n$dirty`nCommit or stash them first." }
  $untracked = @((Get-Git @('ls-files', '--others', '--exclude-standard')).Out -split "`n" | Where-Object { $_ })
  Write-Log ("  ok   working tree clean (untracked files ignored: {0})" -f $untracked.Count)
  foreach ($file in @($Migration, $BeginnerMigration, $OrderMigration, $EventMigration)) { if (-not (Test-Path $file)) { Stop-Deploy "migration file missing: $file" } }
  Write-Log "  ok   migrations to run: $(Split-Path -Leaf $Migration), $(Split-Path -Leaf $BeginnerMigration), $(Split-Path -Leaf $OrderMigration), $(Split-Path -Leaf $EventMigration)"
  if ((Get-Git @('merge-base', '--is-ancestor', 'master', $Branch)).Code -ne 0) { Stop-Deploy "master is not an ancestor of $Branch, so master cannot fast-forward to it" }
  Write-Log "  ok   master is an ancestor of $Branch (fast-forward possible)"
  if ($DryRun -or [Console]::IsInputRedirected) { $env:GIT_TERMINAL_PROMPT = '0'; $env:GCM_INTERACTIVE = 'never' }   # never wait for a sign-in nobody can answer
  $fetch = Invoke-Logged 'git' @('fetch', 'origin', 'master')
  Remove-Item Env:GIT_TERMINAL_PROMPT, Env:GCM_INTERACTIVE -ErrorAction SilentlyContinue
  if ($fetch.Code -ne 0) {
    if ($DryRun) { Write-Log "  warn could not fetch origin/master (dry run goes on)" 'Yellow' } else { Stop-Deploy 'git fetch origin master failed (network or GitHub sign-in)' }
  } elseif ((Get-Git @('merge-base', '--is-ancestor', 'origin/master', $Branch)).Code -ne 0) {
    Stop-Deploy "origin/master has commits that $Branch does not, so the push would be rejected. Merge them first."
  } else { Write-Log "  ok   origin/master is an ancestor of $Branch (the push will fast-forward)" }
  # The commit Render runs now = what to roll back to if the new version misbehaves.
  $RollbackTo = (Get-Git @('rev-parse', '--short=7', 'origin/master')).Out
  if (-not $RollbackTo) { $RollbackTo = $ExpectedRollback }
  if ($RollbackTo -ne $ExpectedRollback) { Write-Log ("  note origin/master is {0}, not {1}: {0} is the rollback commit" -f $RollbackTo, $ExpectedRollback) 'Yellow' }
  Write-Log "  ok   rollback commit (live now, origin/master): $RollbackTo"
  $node = Invoke-Logged 'node' @('--version')
  if ($node.Code -ne 0) { Stop-Deploy 'node is not available on PATH' }
  Write-Log "  ok   node $($node.Text)"

  $settings = Get-Settings
  foreach ($v in $DbVars) { Remove-Item -Path "Env:$v" -ErrorAction SilentlyContinue }
  if ($DryRun) {
    $env:DB_SESSION_SQL_MODE = $TidbSqlMode   # TiDB's sql_mode on every local connection
    $pw = Read-Secret 'Local database password (Enter = the one in backend\.env)'
    if ($pw) { $env:DB_PASSWORD = $pw }
    $pw = $null
    $expect = 'local'
  } else {
    $env:DB_HOST = $settings.tidb_host
    $env:DB_PORT = "$($settings.tidb_port)"
    $env:DB_USER = $settings.tidb_user
    $env:DB_NAME = 'learnifyx_db'
    $env:DB_SSL = 'true'
    $expect = 'tidb'
    if ($CheckOnly -and @('localhost', '127.0.0.1', '::1') -contains $settings.tidb_host) {
      # Lets -CheckOnly be tried against the local database; a real run always requires TiDB.
      $env:DB_SSL = 'false'; $expect = 'local'
      Write-Log '  CHECK ONLY: tidb_host is local, so this checks a local database without TLS (a real run refuses it)' 'Yellow'
    }
    $pw = Read-Secret ("Database password for {0} at {1}" -f $settings.tidb_user, $settings.tidb_host)
    if (-not $pw -and $expect -eq 'tidb') { Stop-Deploy 'no TiDB password entered' }
    if ($pw) { $env:DB_PASSWORD = $pw }
    $pw = $null
  }
  $chk = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'check', '--expect', $expect) $Backend
  if ($chk.Code -ne 0) { Stop-Deploy ("the {0} database connection check failed (see the FAILED line above)" -f $(if ($DryRun) { 'local' } else { 'TiDB' })) }
  Set-State 'database' $(if ($DryRun) { 'local (TiDB sql_mode)' } elseif ($CheckOnly) { "$($settings.tidb_host) (checked only)" } else { "TiDB $($settings.tidb_host)" })
  if ($CheckOnly) {
    Write-Log ''
    Write-Log 'CHECK ONLY: step 0 passed. Stopping here: nothing was changed, nothing was pushed.' 'Green'
    throw (New-Object System.Exception 'DEPLOYCHECKONLY')
  }

  # ---------------- 0b. push the branch + GitHub Actions "tests" ----------------
  Start-Step '0b' "Push $Branch + GitHub Actions `"tests`""
  $head = (Get-Git @('rev-parse', 'HEAD')).Out
  $repo = ''
  $originUrl = (Get-Git @('remote', 'get-url', 'origin')).Out
  if ($originUrl -match 'github\.com[:/]+([^/]+)/([^/]+?)(\.git)?/?$') { $repo = "$($Matches[1])/$($Matches[2])" }
  if (-not $repo) { Stop-Deploy "origin ($originUrl) is not a GitHub repository, so the GitHub Actions run cannot be checked" }
  $actionsUrl = "https://github.com/$repo/actions/workflows/$Workflow`?query=branch%3A$Branch"
  $gh = Get-Command gh -ErrorAction SilentlyContinue
  if ($DryRun) {
    Write-Log ("  DRY RUN: skipped `"git push origin {0}`" and the wait for the `"tests`" run on {1}." -f $Branch, $head.Substring(0, 7)) 'Yellow'
    Write-Log ("  DRY RUN: the real run would use {0}" -f $(if ($gh) { "gh ($($gh.Source)): gh auth status, then gh run watch" } else { "no gh CLI on PATH -> it prints $actionsUrl and asks `"Is the run green? (y/n)`"" })) 'Yellow'
  } else {
    if ($Branch -eq 'master') { Stop-Deploy 'refusing to push master in this step' }   # checked in step 0 too
    if ([Console]::IsInputRedirected) { $env:GIT_TERMINAL_PROMPT = '0'; $env:GCM_INTERACTIVE = 'never' }
    $pb = Invoke-Logged 'git' @('push', 'origin', $Branch)
    Remove-Item Env:GIT_TERMINAL_PROMPT, Env:GCM_INTERACTIVE -ErrorAction SilentlyContinue
    if ($pb.Code -ne 0) { Stop-Deploy "git push origin $Branch failed (network or GitHub sign-in). Nothing else was done." }
    Set-State 'branch pushed' "$Branch $($head.Substring(0, 7)) (master and Render unchanged)"

    $useGh = $false
    if ($gh) {
      $au = Invoke-Logged 'gh' @('auth', 'status')
      if ($au.Code -eq 0) { $useGh = $true } else { Write-Log '  gh is installed but not signed in (gh auth login); asking you instead.' 'Yellow' }
    } else { Write-Log '  gh CLI not found on PATH; asking you instead.' 'Yellow' }

    if ($useGh) {
      # Find the run for this exact commit (it can take a few seconds to appear after the push).
      $run = $null
      $findUntil = (Get-Date).AddMinutes(5)
      while (-not $run) {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $js = & gh run list -R $repo --workflow $Workflow --branch $Branch --limit 30 --json 'databaseId,headSha,status,conclusion,url,event,createdAt' 2>$null } finally { $ErrorActionPreference = $old }
        if ($LASTEXITCODE -eq 0 -and $js) {
          $run = @(("$js" | ConvertFrom-Json) | Where-Object { $_.headSha -eq $head } | Sort-Object createdAt -Descending) | Select-Object -First 1
        }
        if ($run) { break }
        if ((Get-Date) -gt $findUntil) { Stop-Deploy "no `"tests`" run for $($head.Substring(0, 7)) appeared within 5 minutes. Check $actionsUrl. Nothing else was done." }
        Write-Log '  waiting for the "tests" run of this commit to appear...'
        Start-Sleep -Seconds 10
      }
      Write-Log ("  run {0} ({1}): {2}" -f $run.databaseId, $run.event, $run.url)
      Write-Log '  > gh run watch (live view below; the run takes ~15-25 minutes)'
      $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
      try { & gh run watch $run.databaseId -R $repo --exit-status --interval 30 } finally { $ErrorActionPreference = $old }
      $view = Invoke-Logged 'gh' @('run', 'view', "$($run.databaseId)", '-R', $repo, '--json', 'status,conclusion,url,jobs')
      $v = $null
      try { $v = $view.Text | ConvertFrom-Json } catch { }
      if ($null -eq $v) { Stop-Deploy "could not read the result of run $($run.databaseId) ($($run.url)). Nothing else was done." }
      if ($v.status -ne 'completed' -or $v.conclusion -ne 'success') {
        Write-Log ("  run {0}: status {1}, conclusion {2}" -f $run.databaseId, $v.status, $v.conclusion) 'Red'
        foreach ($j in @($v.jobs)) {
          if (@('success', 'skipped') -contains "$($j.conclusion)") { continue }
          Write-Log ("  job '{0}': {1}" -f $j.name, $(if ($j.conclusion) { $j.conclusion } else { $j.status })) 'Red'
          foreach ($st in @($j.steps)) { if (@('failure', 'cancelled', 'timed_out') -contains "$($st.conclusion)") { Write-Log ("    step '{0}': {1}" -f $st.name, $st.conclusion) 'Red' } }
        }
        # The failing tests: tests/run.mjs prints "x <suite>: <test>" lines and a summary table.
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $lf = @(& gh run view $run.databaseId -R $repo --log-failed 2>$null) } finally { $ErrorActionPreference = $old }
        $esc = [char]27
        $hits = @($lf | ForEach-Object { ("$_" -replace "$esc\[[0-9;]*m", '') } | Where-Object { $_ -match '\sx \S+: |FAILED|Stopped early|##\[error\]' } | Select-Object -Last 50)
        if ($hits.Count) { Write-Log '  failing tests / errors (from gh run view --log-failed):' 'Red'; $hits | ForEach-Object { Write-Log ("    " + ($_ -replace '^[^\t]*\t[^\t]*\t', '')) 'Red' } }
        Write-Log "  full run: $($v.url) (report artifact: test-results)" 'Red'
        Stop-Deploy ("the GitHub Actions run `"tests`" on {0} is {1}. No database, master or Render change was made." -f $head.Substring(0, 7), $(if ($v.conclusion) { $v.conclusion } else { $v.status }))
      }
      Set-State 'github actions' "tests run $($run.databaseId) green on $($head.Substring(0, 7))"
    } else {
      Write-Log "  Open: $actionsUrl" 'Yellow'
      Write-Log ("  Wait for the `"tests`" run of commit {0} to FINISH (about 15-25 minutes), then answer." -f $head.Substring(0, 7)) 'Yellow'
      $g = (Read-Answer 'Is the run green? (y/n)').Trim().ToLower()
      Write-Log "  Is the run green? (y/n) -> $g"
      if ($g -ne 'y') { Stop-Deploy "the `"tests`" run is not green (your answer). Look at the failing jobs at $actionsUrl. No database, master or Render change was made." }
      Set-State 'github actions' "tests run on $($head.Substring(0, 7)) green (confirmed by you)"
    }
  }

  # ---------------- 1. tags ----------------
  Start-Step '1' 'Tags'
  $tags = [ordered]@{ 'pre-logic-fixes' = 'master'; 'final-pass-2' = $Branch }
  $newTags = @()
  foreach ($tag in $tags.Keys) {
    $at = (Get-Git @('rev-parse', '--short', $tags[$tag])).Out
    $has = Get-Git @('rev-parse', '-q', '--verify', "refs/tags/$tag")
    if ($has.Code -eq 0) { Write-Log ("  skip {0} already exists ({1})" -f $tag, $has.Out.Substring(0, 7)); $newTags += $tag; continue }
    if ($DryRun) { Write-Log ("  DRY RUN: would create tag {0} on {1} ({2}); not created, so the real run tags the right commit" -f $tag, $tags[$tag], $at) 'Yellow'; continue }
    $r = Invoke-Logged 'git' @('tag', $tag, $tags[$tag])
    if ($r.Code -ne 0) { Stop-Deploy "could not create tag $tag" }
    Write-Log ("  ok   tag {0} on {1} ({2})" -f $tag, $tags[$tag], $at)
    $newTags += $tag
  }
  Set-State 'tags' $(if ($DryRun) { 'not created (dry run)' } else { ($newTags -join ', ') + ' (local only, not pushed yet)' })

  # ---------------- 2. backup ----------------
  Start-Step '2' 'Backup'
  $backupDir = Join-Path $Root ('backups\{0}_{1}' -f $(if ($DryRun) { 'local' } else { 'tidb' }), $Stamp)
  $b = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'backup', $backupDir) $Backend
  if ($b.Code -ne 0) { Stop-Deploy "the backup failed (see the BAD lines above). Partial files are in $backupDir. The database was not changed." }
  Set-State 'backup' $backupDir

  # ---------------- 3. migration ----------------
  Start-Step '3' 'Migration tidb_29_logic_fixes.sql'
  $m = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'migrate', $Migration, '--skip', 'chk_aq_options_by_type') $Backend
  if ($m.Code -ne 0) { Stop-Deploy "the migration stopped at a statement that failed (see ERROR above). Statements before it are applied; the backup is in $backupDir." }
  $mOk = (($m.Text -split "`n" | Where-Object { $_ -like 'OK: *' } | Select-Object -Last 1) -replace '^OK: ', '')
  # tidb_29 is already on TiDB: every ADD/CREATE must report "already applied". USE and the idempotent
  # MODIFY COLUMN always run ("OK ... affected rows: 0"); anything that really changed something stops here.
  $newWork = @($m.Text -split "`n" | Where-Object { $_ -match '^OK\s+\[' -and ($_ -cmatch '\b(ADD|CREATE|DROP)\b' -or $_ -notmatch 'affected rows: 0\b') })
  if ($mOk -notmatch '\b[1-9]\d* already applied' -or $newWork.Count) {
    $newWork | ForEach-Object { Write-Log "  not already applied: $_" 'Red' }
    Stop-Deploy "tidb_29 was expected to be fully applied already, but the migration changed something (got: $mOk). Stopping before any push; the backup is in $backupDir."
  }
  Write-Log "  ok   tidb_29 already applied: $mOk"

  # ---------------- 3b. migration 30 ----------------
  # New with Phase 1C: added the first time, "already applied" every time after. The code that is live now runs on
  # these columns too (nullable, never read by it), so going back to an older version needs no database change.
  Start-Step '3b' 'Migration tidb_30_beginner_access.sql'
  $m30 = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'migrate', $BeginnerMigration) $Backend
  if ($m30.Code -ne 0) { Stop-Deploy "tidb_30 stopped at a statement that failed (see ERROR above). Nothing is pushed; the live site is unchanged and works with or without these columns. Running the deploy again is safe. The backup is in $backupDir." }
  $added = @($m30.Text -split "`n" | Where-Object { $_ -cmatch '^OK\s+\[.*\bADD COLUMN\b' }).Count
  $already = @($m30.Text -split "`n" | Where-Object { $_ -cmatch '^ALREADY\s+\[.*\bADD COLUMN\b' }).Count
  if ($added + $already -ne 6) { Stop-Deploy "tidb_30 should add 6 columns or find them there, but reported $added added and $already already applied. Stopping before any push; the backup is in $backupDir." }
  $m30Ok = $(if ($added -eq 0) { 'already applied' } else { "$added column(s) added" + $(if ($already) { ", $already already there" } else { '' }) })
  Write-Log "  ok   tidb_30: $m30Ok"
  Set-State 'migration' "tidb_29: $mOk; tidb_30: $m30Ok"

  # ---------------- 3c. migration 31 ----------------
  # New with Phase 1C, after 30: the order of a page's answers. Nullable and never read by the live version either.
  Start-Step '3c' 'Migration tidb_31_answer_order.sql'
  $m31 = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'migrate', $OrderMigration) $Backend
  if ($m31.Code -ne 0) { Stop-Deploy "tidb_31 stopped at a statement that failed (see ERROR above). Nothing is pushed; the live site is unchanged and works with or without these columns. Running the deploy again is safe. The backup is in $backupDir." }
  $added = @($m31.Text -split "`n" | Where-Object { $_ -cmatch '^OK\s+\[.*\bADD COLUMN\b' }).Count
  $already = @($m31.Text -split "`n" | Where-Object { $_ -cmatch '^ALREADY\s+\[.*\bADD COLUMN\b' }).Count
  if ($added + $already -ne 2) { Stop-Deploy "tidb_31 should add 2 columns or find them there, but reported $added added and $already already applied. Stopping before any push; the backup is in $backupDir." }
  $m31Ok = $(if ($added -eq 0) { 'already applied' } else { "$added column(s) added" + $(if ($already) { ", $already already there" } else { '' }) })
  Write-Log "  ok   tidb_31: $m31Ok"
  Set-State 'migration' "tidb_29: $mOk; tidb_30: $m30Ok; tidb_31: $m31Ok"

  # ---------------- 3d. migration 32 ----------------
  # New with Phase 6, after 31: the id of a finished lesson step, and the index that keeps one row per student and id.
  # Counted both: a column without its index would let a step in twice. The live version never writes the column (NULLs do not collide).
  Start-Step '3d' 'Migration tidb_32_mission_event_id.sql'
  $m32 = Invoke-Logged 'node' @('scripts/deploy_db.mjs', 'migrate', $EventMigration) $Backend
  if ($m32.Code -ne 0) { Stop-Deploy "tidb_32 stopped at a statement that failed (see ERROR above). Nothing is pushed; the live site is unchanged and works with or without this column and index. Running the deploy again is safe. The backup is in $backupDir." }
  $added = @($m32.Text -split "`n" | Where-Object { $_ -cmatch '^OK\s+\[.*\b(ADD COLUMN|UNIQUE INDEX)\b' }).Count
  $already = @($m32.Text -split "`n" | Where-Object { $_ -cmatch '^ALREADY\s+\[.*\b(ADD COLUMN|UNIQUE INDEX)\b' }).Count
  if ($added + $already -ne 2) { Stop-Deploy "tidb_32 should add a column and an index or find them there, but reported $added added and $already already applied. Stopping before any push; the backup is in $backupDir." }
  $m32Ok = $(if ($added -eq 0) { 'already applied' } else { "$added of column and index added" + $(if ($already) { ", $already already there" } else { '' }) })
  Write-Log "  ok   tidb_32: $m32Ok"
  Set-State 'migration' "tidb_29: $mOk; tidb_30: $m30Ok; tidb_31: $m31Ok; tidb_32: $m32Ok"

  # ---------------- 4. tasks ----------------
  Start-Step '4' 'Tasks and TiDB audit'
  $l = Invoke-Logged 'node' @('scripts/load_tasks.mjs') $Backend
  if ($l.Code -ne 0 -or $l.Text -notmatch 'tasks: \d+ added, \d+ updated') { Stop-Deploy 'load_tasks.mjs failed. The schema is migrated; the task bank may be partly loaded (re-running it is safe).' }
  $vk = Invoke-Logged 'node' @('scripts/verify_task_keys.mjs', '--mark') $Backend
  if ($vk.Code -ne 0 -or $vk.Text -notmatch '\b20/20 tasks verified \(0 problems\)') { Stop-Deploy 'verify_task_keys.mjs --mark did not report "20/20 tasks verified (0 problems)". Unverified tasks are not served.' }
  $au = Invoke-Logged 'node' @('scripts/tidb_audit.mjs') $Backend
  if ($au.Code -ne 0 -or $au.Text -notmatch ':\s*0 error\(s\)') { Stop-Deploy 'tidb_audit.mjs did not report 0 errors. Nothing is pushed.' }
  Set-State 'tasks' 'loaded, 20/20 verified, tidb_audit 0 errors'
  foreach ($v in $DbVars) { Remove-Item -Path "Env:$v" -ErrorAction SilentlyContinue }   # no database step after this one
  Write-Log '  the database password is cleared from this process (no later step needs it)'

  # ---------------- summary + the one question ----------------
  Start-Step '-' 'Summary'
  $range = (Get-Git @('log', '--oneline', "master..$Branch")).Out
  $count = @($range -split "`n" | Where-Object { $_ }).Count
  $head = (Get-Git @('rev-parse', $Branch)).Out
  Write-Log ("  master moves to {0} ({1}): {2} new commit(s). Latest:" -f $Branch, $head.Substring(0, 7), $count)
  ($range -split "`n" | Select-Object -First 8) | ForEach-Object { if ($_) { Write-Log "    $_" } }
  foreach ($k in $State.Keys) { Write-Log ("  {0}: {1}" -f $k, $State[$k]) }
  if ($DryRun) {
    Write-Log '  DRY RUN: the real run asks "Continue? (y/n)" here.' 'Yellow'
  } else {
    Write-Log ("  Render: {0} | {1} | {2}" -f $settings.api_url, $settings.ml_url, $settings.web_url)
    $answer = (Read-Answer 'Continue? (y/n)').Trim().ToLower()
    Write-Log "  Continue? (y/n) -> $answer"
    if ($answer -ne 'y') { Stop-Deploy 'you answered no to "Continue?". Nothing was pushed; the TiDB changes above stay (they are additive).' }
  }

  # ---------------- 5. git ----------------
  Start-Step '5' 'Git: master fast-forward + push'
  if ($DryRun) {
    Write-Log ("  DRY RUN: skipped `"git fetch . {0}:master`", `"git push origin master`" and the tag push." -f $Branch) 'Yellow'
  } else {
    $f = Invoke-Logged 'git' @('fetch', '.', "${Branch}:master")
    if ($f.Code -ne 0) { Stop-Deploy "git fetch . ${Branch}:master failed; master was not moved. Nothing pushed." }
    Set-State 'local master' $head.Substring(0, 7)
    $p = Invoke-Logged 'git' @('push', 'origin', 'master')
    if ($p.Code -ne 0) { Stop-Deploy 'git push origin master failed. Local master is moved; origin and Render are unchanged.' }
    Set-State 'pushed' "master $($head.Substring(0, 7))"
    if ($newTags.Count) {
      $pt = Invoke-Logged 'git' (@('push', 'origin') + $newTags)
      if ($pt.Code -ne 0) { Stop-Deploy ("pushing the tags {0} failed. master IS pushed and Render is deploying." -f ($newTags -join ', ')) }
      Set-State 'tags pushed' ($newTags -join ', ')
    }
  }

  # ---------------- 6. wait for Render ----------------
  Start-Step '6' 'Wait for Render'
  if ($DryRun) {
    Write-Log '  DRY RUN: skipped (nothing was pushed).' 'Yellow'
  } else {
    $svc = [ordered]@{
      api = ($settings.api_url.TrimEnd('/') + '/api/health/live')
      ml  = ($settings.ml_url.TrimEnd('/') + '/health/live')
      web = ($settings.web_url.TrimEnd('/') + '/version.json')
    }
    $folder = @{}
    foreach ($k in $svc.Keys) {
      $folder[$k] = Get-ServiceFolder "learnifyx-$k"
      if (-not $folder[$k]) { Write-Log "  warn no rootDir for learnifyx-$k in render.yaml: it must report the new commit" 'Yellow' }
    }
    $done = @{}
    $deadline = (Get-Date).AddMinutes(20)
    while ($done.Count -lt $svc.Count) {
      if ((Get-Date) -gt $deadline) {
        $left = ($svc.Keys | Where-Object { -not $done.ContainsKey($_) }) -join ', '
        Stop-Deploy "Render did not report the new commit within 20 minutes for: $left. master is pushed; check those services' Events in Render (a failed build keeps the old version live)."
      }
      $line = @()
      foreach ($k in $svc.Keys) {
        if ($done.ContainsKey($k)) { $line += "${k}: ok"; continue }
        $r = Get-Json ($svc[$k] + '?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
        if ($null -eq $r) { $line += "${k}: waking/building"; continue }
        $hasField = Test-Prop $r 'commit'
        $commit = "$(Get-Prop $r 'commit')"
        if ($hasField -and $commit -eq $head) { $done[$k] = $true; $line += "${k}: new"; continue }
        if ($hasField -and -not $commit) {
          Write-Log ("  {0} answers but reports no commit (RENDER_GIT_COMMIT is empty)." -f $k) 'Yellow'
          Read-Answer "Check in Render that learnifyx-$k shows the deploy of $($head.Substring(0, 7)) as Live, then press Enter" | Out-Null
          Write-Log "  ${k}: confirmed by you in Render"
          $done[$k] = $true; $line += "${k}: new (confirmed)"; continue
        }
        if ($hasField -and (Test-FolderUnchanged $commit $head $folder[$k])) {
          $short = $commit.Substring(0, 7)
          Write-Log ("  {0}: runs {1}; nothing in {2}/ changed between {1} and {3}, so Render does not rebuild it. Up to date." -f $k, $short, $folder[$k], $head.Substring(0, 7))
          $NotRebuilt += "learnifyx-$k ($short)"
          $done[$k] = $true; $line += "${k}: up to date ($short)"; continue
        }
        $was = if ($hasField) { $commit.Substring(0, [Math]::Min(7, $commit.Length)) } else { 'old build' }
        $line += "${k}: $was"
      }
      Write-Log ("  {0:mm\:ss} elapsed - {1}" -f ((Get-Date) - $deadline.AddMinutes(-20)), ($line -join ' | '))
      if ($done.Count -lt $svc.Count) { Start-Sleep -Seconds 20 }
    }
    Set-State 'render' $("api, ml and web run the code of $($head.Substring(0, 7))" + $(if ($NotRebuilt.Count) { "; not rebuilt, folder unchanged: $($NotRebuilt -join ', ')" } else { '' }))
    # Runtime versions: API and the web build on Node 24 (render.yaml NODE_VERSION 24, engines 24.x);
    # the ML service is Python (PYTHON_VERSION in render.yaml), so it reports python, not node.
    $apiLive = Get-Json ($svc['api'] + '?t=v' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
    $webLive = Get-Json ($svc['web'] + '?t=v' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
    $mlLive = Get-Json ($svc['ml'] + '?t=v' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
    $apiNode = "$(Get-Prop $apiLive 'node')"; $webNode = "$(Get-Prop $webLive 'node')"; $mlPy = "$(Get-Prop $mlLive 'python')"
    Write-Log ("  runtimes: api node {0} | web built with node {1} | ml python {2}" -f $apiNode, $webNode, $mlPy)
    if ($apiNode -notmatch '^v24\.') { Stop-Deploy "the API reports Node '$apiNode', not 24.x. The new version IS live." }
    if ($webNode -notmatch '^v24\.') { Stop-Deploy "the web build reports Node '$webNode', not 24.x. The new version IS live." }
    Set-State 'runtimes' "api node $apiNode, web node $webNode, ml python $mlPy"
  }

  # ---------------- 7. live checks ----------------
  Start-Step '7' 'Live smoke test + live UI check + device reset check'
  if ($DryRun) {
    Write-Log '  DRY RUN: skipped smoke_live.mjs, smoke_live_ui.mjs and check_device_reset_live.mjs (they run against the live site).' 'Yellow'
  } else {
    $env:SMOKE_ADMIN_EMAIL = (Read-Answer 'Teacher/admin email for the live checks').Trim()
    $env:SMOKE_ADMIN_PASSWORD = Read-Secret 'Password (hidden)'
    $s1 = Invoke-Logged 'node' @('scripts/smoke_live.mjs', $settings.api_url) $Backend
    if ($s1.Code -ne 0 -or $s1.Text -notmatch 'ALL PASSED') { Stop-Deploy 'smoke_live.mjs did not end with ALL PASSED. The new version IS live; see the FAIL lines, and Render rollback below if needed.' }
    $uiDir = Join-Path $LogDir "ui_$Stamp"
    $s2 = Invoke-Logged 'node' @('scripts/smoke_live_ui.mjs', $settings.web_url, $settings.api_url, '--out', $uiDir) $Backend
    if ($s2.Code -ne 0 -or $s2.Text -notmatch 'ALL PASSED') { Stop-Deploy "smoke_live_ui.mjs had a FAIL (screenshots in $uiDir). The new version IS live." }
    $skUi = Get-Skips $s2.Text
    $s3 = Invoke-Logged 'node' @('scripts/check_device_reset_live.mjs', $settings.api_url) $Backend
    if ($s3.Code -ne 0 -or $s3.Text -notmatch 'ALL PASSED') { Stop-Deploy 'check_device_reset_live.mjs did not end with ALL PASSED. The new version IS live.' }
    $skDev = Get-Skips $s3.Text
    Clear-Secrets
    $skNote = if ($skUi + $skDev) { " ($($skUi + $skDev) device-lock step(s) skipped: device lock is off)" } else { '' }
    Set-State 'live checks' "smoke_live ALL PASSED, UI check ALL PASSED (screenshots $uiDir), device reset ALL PASSED$skNote"
  }

  # ---------------- 8. real phone ----------------
  Start-Step '8' 'Real phone check'
  if ($DryRun) {
    Write-Log '  DRY RUN: skipped the phone question and the demo-saturday tag.' 'Yellow'
  } else {
    $ok = (Read-Answer 'Quick real-phone check: open the site on your phone, join nothing, just log in and open one task page. Layout OK and no errors? (y/n)').Trim().ToLower()
    Write-Log "  phone check -> $ok"
    if ($ok -eq 'y' -and (Get-Git @('rev-parse', '-q', '--verify', 'refs/tags/demo-saturday')).Code -eq 0) {
      Write-Log '  skip demo-saturday already exists (from an earlier deploy); not moved'
    } elseif ($ok -eq 'y') {
      $r = Invoke-Logged 'git' @('tag', 'demo-saturday', 'master')
      if ($r.Code -ne 0) { Stop-Deploy 'could not create tag demo-saturday (does it exist already?)' }
      $r = Invoke-Logged 'git' @('push', 'origin', 'demo-saturday')
      if ($r.Code -ne 0) { Stop-Deploy 'pushing tag demo-saturday failed (the deploy itself is fine)' }
      Set-State 'demo tag' 'demo-saturday pushed'
    } else {
      Stop-Deploy 'the real-phone check failed; follow the Render rollback steps below.'
    }
  }

  # ---------------- 9. pinger ----------------
  Start-Step '9' 'Keep-awake pinger'
  $api = if (Get-Prop $settings 'api_url') { "$(Get-Prop $settings 'api_url')".TrimEnd('/') } else { 'https://learnifyx-api.onrender.com' }
  $ml = if (Get-Prop $settings 'ml_url') { "$(Get-Prop $settings 'ml_url')".TrimEnd('/') } else { 'https://learnifyx-ml.onrender.com' }
  Write-Log ''
  Write-Log 'DONE.' 'Green'
  Write-Log ("Set up the cron-job.org pinger: every 10 minutes GET {0}/api/health/live and {1}/health/live" -f $api, $ml) 'Green'
} catch {
  $failure = $_
  if ("$($failure.Exception.Message)" -eq 'DEPLOYCHECKONLY') { $failure = $null }
} finally {
  Clear-Secrets
  foreach ($v in $DbVars) { Remove-Item -Path "Env:$v" -ErrorAction SilentlyContinue }
  Pop-Location -ErrorAction SilentlyContinue
  if ($failure) {
    $msg = "$($failure.Exception.Message)"
    if ($msg.StartsWith('DEPLOYFAIL|')) { $msg = $msg.Substring(11) } else { $msg = "unexpected error: $msg (line $($failure.InvocationInfo.ScriptLineNumber))" }
    Write-Log ''
    Write-Log ("FAILED at step {0}: {1}" -f $script:CurrentStep, $msg) 'Red'
    Write-Log 'State now:' 'Red'
    if ($State.Count) { foreach ($k in $State.Keys) { Write-Log ("  {0}: {1}" -f $k, $State[$k]) 'Red' } } else { Write-Log '  nothing was changed' 'Red' }
    if ($State.Contains('pushed')) {
      # master is pushed, so Render runs (or is building) the new version: how to go back.
      $rb = if ($RollbackTo) { $RollbackTo } else { $ExpectedRollback }
      Write-Log ''
      Write-Log ("ROLLBACK on Render to commit {0} (the version that was live before this deploy):" -f $rb) 'Yellow'
      Write-Log '  For each service, learnifyx-api, learnifyx-ml and learnifyx-web, in the Render Dashboard:' 'Yellow'
      Write-Log ("    open the service -> Events -> the successful deploy of commit {0} -> Rollback -> confirm." -f $rb) 'Yellow'
      if ($NotRebuilt.Count) { Write-Log ("  Leave {0} alone: this deploy did not change it, so there is nothing to roll back." -f ($NotRebuilt -join ', ')) 'Yellow' }
      Write-Log '  Wait until each shows that deploy as Live (the API health check is /api/health/live).' 'Yellow'
      Write-Log '  A Dashboard rollback turns OFF auto-deploy for that service; turn it back on in Settings once a fix is pushed.' 'Yellow'
      if ($backupDir) { Write-Log "  TiDB backup taken before the migration: $backupDir" 'Yellow' }
      Write-Log '  The migration only adds columns and tables, so the old version runs on the migrated database.' 'Yellow'
      Write-Log '  GitHub master stays on the new commit; do not force-push it. Fix forward and deploy again.' 'Yellow'
    } elseif ($State.Contains('branch pushed')) {
      Write-Log "  only $Branch was pushed (for GitHub Actions); master and Render are unchanged" 'Red'
    } else { Write-Log '  nothing was pushed; Render still runs the previous version' 'Red' }
    Write-Log "Log: $LogFile" 'Red'
    $exitCode = 1
  } else {
    Write-Log "Log: $LogFile"
  }
  [Console]::OutputEncoding = $PrevOutputEncoding
}
exit $exitCode
