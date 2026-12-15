@echo off
chcp 65001 >nul
set "SCB_ENTRY=%~f0"
set "SCB_SCRIPT=%TEMP%\scb-one-click.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$raw = Get-Content -LiteralPath $env:SCB_ENTRY -Raw -Encoding UTF8; $mark = '#' + ' FULLACC01-SCRIPT'; $at = $raw.LastIndexOf($mark); if ($at -lt 0) { Write-Host 'The one-click entry is incomplete.'; exit 2 }; $utf8 = New-Object System.Text.UTF8Encoding $true; [IO.File]::WriteAllText($env:SCB_SCRIPT, $raw.Substring($at), $utf8)"
if errorlevel 1 exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCB_SCRIPT%" %*
set "EXITCODE=%ERRORLEVEL%"
if not "%EXITCODE%"=="0" echo Acceptance stopped. Exit code %EXITCODE%.
pause
exit /b %EXITCODE%
# FULLACC01-SCRIPT
# FULLACC01 one-click acceptance.
# Save this file as UTF-8 with BOM so Windows PowerShell 5.1 reads the Chinese text correctly.
# Double-click accept-full.cmd. After merge it reads main. Pass -Branch only for an unmerged task branch.
# D:\Projects\small-city-basketball is never read or written by git.
param(
    [string]$Dest = 'D:\Projects\small-city-basketball-full-accept',
    [string]$Github = 'https://github.com/xyq-dev/small-city-basketball.git',
    [string]$Branch = 'main',
    [string]$DevDir = 'D:\Projects\small-city-basketball',
    [switch]$SkipTests,
    [switch]$SkipInstall,
    [switch]$SkipDevTools
)

$ErrorActionPreference = 'Stop'
if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {
    $PSNativeCommandUseErrorActionPreference = $false
}
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
if ($env:OS -eq 'Windows_NT' -and $env:SystemRoot) {
    & "$env:SystemRoot\System32\chcp.com" 65001 | Out-Null
}
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'

function Fail([string]$Message) {
    Write-Host $Message -ForegroundColor Red
    exit 1
}

function Get-NodeMajor {
    # Printing an expression colors the number when FORCE_COLOR is set. PowerShell then
    # rejects the visible digits: Cannot convert value "23" to type System.Int32.
    # Write the major version as digits only, and accept it only after the exit code is 0.
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCommand) { Fail '未找到 Node.js。需要 22 或更高版本。' }
    $versionText = & $nodeCommand.Source -e "process.stdout.write(String(process.versions.node.split('.')[0]) + '\n')"
    $versionCode = $LASTEXITCODE
    if ($versionCode -ne 0) { Fail "无法读取 Node.js 版本，已停止。退出码 $versionCode。" }
    if ($versionText -is [System.Array]) { Fail 'Node.js 版本输出无效，已停止。' }
    $versionRaw = ''
    if ($null -ne $versionText) { $versionRaw = ([string]$versionText).TrimEnd("`r", "`n") }
    if ($versionRaw -notmatch '^[0-9]+$') { Fail 'Node.js 版本输出无效，已停止。' }
    $parsed = 0
    if (-not [int]::TryParse($versionRaw, [ref]$parsed)) { Fail 'Node.js 版本输出无效，已停止。' }
    return $parsed
}


function Normalize-Remote([string]$Url) {
    if ([string]::IsNullOrWhiteSpace($Url)) { return '' }
    $text = $Url.Trim()
    if ($text.EndsWith('.git', [StringComparison]::OrdinalIgnoreCase)) {
        $text = $text.Substring(0, $text.Length - 4)
    }
    return $text.TrimEnd('/', '\').ToLowerInvariant()
}

function Test-SameOrInside([string]$Parent, [string]$Child) {
    $sep = [IO.Path]::DirectorySeparatorChar
    $parentPath = $Parent.TrimEnd('\', '/')
    $childPath = $Child.TrimEnd('\', '/')
    if ($childPath.Equals($parentPath, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    return $childPath.StartsWith($parentPath + $sep, [StringComparison]::OrdinalIgnoreCase)
}

if ($Branch -notmatch '^[A-Za-z0-9._/-]+$' -or $Branch.Contains('..') -or $Branch.StartsWith('/') -or $Branch.EndsWith('/')) {
    Fail '分支名称无效，已停止。'
}

try {
    $destFull = [IO.Path]::GetFullPath($Dest)
    $devFull = [IO.Path]::GetFullPath($DevDir)
} catch {
    Fail '验收目录或开发目录的路径无效，已停止。'
}
if ((Test-SameOrInside $devFull $destFull) -or (Test-SameOrInside $destFull $devFull)) {
    Fail '验收目录与开发目录重叠，已停止，没有修改开发目录。'
}

if (-not (Get-Command git -CommandType Application -ErrorAction SilentlyContinue)) { Fail '未找到 git。' }
$nodeMajor = Get-NodeMajor
if ($nodeMajor -lt 22) { Fail "Node.js 版本过低：$nodeMajor。需要 22 或更高版本。" }
if (-not $SkipTests) {
    if ($env:OS -eq 'Windows_NT') {
        if (-not (Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue)) { Fail '未找到 npm.cmd。' }
    } elseif (-not (Get-Command npm -CommandType Application -ErrorAction SilentlyContinue)) {
        Fail '未找到 npm。'
    }
}

function Receive-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [string[]]$ArgumentList = @()
    )
    # Windows PowerShell 5.1 turns a native command's stderr into an ErrorRecord.
    # With ErrorAction Stop, git progress and npm engine warnings abort the script
    # before its exit-code check can report the Chinese result. Stop stays in effect
    # for every PowerShell statement outside this call.
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $Executable @ArgumentList 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    foreach ($line in @($output)) {
        if ($null -eq $line) { continue }
        if ($line -is [System.Management.Automation.ErrorRecord]) { Write-Output $line.ToString() }
        else { Write-Output $line }
    }
    if ($null -eq $code) { $code = 0 }
    $global:LASTEXITCODE = $code
}

function git {
    $gitCommand = Get-Command -Name git -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $gitCommand) {
        $global:LASTEXITCODE = 127
        Write-Output '未找到 git。'
        return
    }
    Receive-Native -Executable $gitCommand.Source -ArgumentList @($args)
}

function npm.cmd {
    $npmCommand = Get-Command -Name npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $npmCommand) {
        $global:LASTEXITCODE = 127
        Write-Output '未找到 npm.cmd。'
        return
    }
    Receive-Native -Executable $npmCommand.Source -ArgumentList @($args)
}

$remoteLines = @(git ls-remote --refs $Github "refs/heads/$Branch")
if ($LASTEXITCODE -ne 0) {
    Fail "无法从 GitHub 读取分支 $Branch，已停止。开发目录未改动。"
}
$remotePattern = "^[0-9a-fA-F]{40}\s+refs/heads/$([regex]::Escape($Branch))$"
$remoteHit = $remoteLines | Where-Object { $_ -match $remotePattern } | Select-Object -First 1
if (-not $remoteHit) {
    Fail "GitHub 上没有分支 $Branch，已停止。开发目录未改动。"
}
$expected = ($remoteHit -split '\s+', 2)[0].ToLowerInvariant()

$created = $false
if (Test-Path -LiteralPath $destFull) {
    if (-not (Test-Path -LiteralPath ([IO.Path]::Combine($destFull, '.git')))) {
        Fail "验收目录已存在但不是 Git 仓库，已停止：$destFull"
    }
    $dirty = @(git -C $destFull status --porcelain --untracked-files=all)
    if ($LASTEXITCODE -ne 0) { Fail '无法读取验收目录状态，已停止。' }
    if ($dirty.Count -gt 0) {
        Fail "验收目录有未提交修改，已停止，不会覆盖：$destFull"
    }
} else {
    $parent = [IO.Path]::GetDirectoryName($destFull)
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    New-Item -ItemType Directory -Path $destFull | Out-Null
    $created = $true
    git -C $destFull init -b main | Out-Null
    if ($LASTEXITCODE -ne 0) {
        git -C $destFull init | Out-Null
    }
    if ($LASTEXITCODE -ne 0) {
        if ($created) { Remove-Item -LiteralPath $destFull -Recurse -Force -ErrorAction SilentlyContinue }
        Fail '无法创建验收目录，已停止。开发目录未改动。'
    }
    git -C $destFull remote add origin $Github | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Fail '无法为验收目录登记 GitHub 远端，已停止。'
    }
}

$origin = (git -C $destFull remote get-url origin 2>$null)
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($origin)) {
    git -C $destFull remote add origin $Github | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail '无法为验收目录登记 GitHub 远端，已停止。' }
    $origin = $Github
}
if ((Normalize-Remote $origin) -ne (Normalize-Remote $Github)) {
    git -C $destFull remote set-url origin $Github | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail '无法把验收目录的远端改为 GitHub，已停止，没有覆盖已有文件。' }
}

$acceptRef = 'refs/remotes/origin/full-accept'
git -C $destFull fetch origin "refs/heads/${Branch}:${acceptRef}" | Out-Null
if ($LASTEXITCODE -ne 0) {
    Fail "拉取分支 $Branch 失败，已停止，没有覆盖已有修改。"
}
$fetched = (git -C $destFull rev-parse $acceptRef).Trim().ToLowerInvariant()
if ($LASTEXITCODE -ne 0 -or $fetched -ne $expected) {
    Fail "拉取到的提交与分支 $Branch 的最新 HEAD 不一致，已停止，没有覆盖。"
}

git -C $destFull rev-parse --verify --quiet HEAD | Out-Null
if ($LASTEXITCODE -ne 0) {
    git -C $destFull config core.autocrlf false | Out-Null
    git -C $destFull checkout --detach $acceptRef | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail '无法检出验收分支，已停止。' }
} else {
    $current = (git -C $destFull rev-parse HEAD).Trim().ToLowerInvariant()
    if ($current -ne $expected) {
        git -C $destFull merge-base --is-ancestor HEAD $acceptRef | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Fail '验收目录不能快进到分支 HEAD，已停止，没有覆盖。'
        }
        git -C $destFull merge --ff-only $acceptRef | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Fail '验收目录不能快进到分支 HEAD，已停止，没有覆盖。'
        }
    }
}

$sha = (git -C $destFull rev-parse HEAD).Trim().ToLowerInvariant()
if ($sha -ne $expected) {
    Fail "检出的 $sha 与分支 $Branch HEAD $expected 不一致，已停止。"
}
Write-Output "验收提交 $sha"
Write-Output "与分支 $Branch HEAD 一致。"

$navPath = $destFull
foreach ($part in @('apps', 'wechat', 'components', 'navigation', 'index.js')) {
    $navPath = [IO.Path]::Combine($navPath, $part)
}
if (-not (Test-Path -LiteralPath $navPath -PathType Leaf)) {
    Fail '检出的小程序底栏文件不存在，已停止。'
}
$nav = Get-Content -LiteralPath $navPath -Raw -Encoding UTF8
foreach ($label in @('首页', '赛事', '直播', '我的')) {
    if ($nav -notlike "*label: '$label'*") { Fail "底栏缺少 $label" }
}
if ($nav -match "label: '同城'" -or $nav -match "label: '球队'") {
    Fail '底栏仍包含同城或球队。'
}

if (-not $SkipTests) {
    $npm = if ($env:OS -eq 'Windows_NT') { 'npm.cmd' } else { 'npm' }
    $lock = [IO.Path]::Combine($destFull, 'package-lock.json')
    Push-Location -LiteralPath $destFull
    if ((-not $SkipInstall) -and (Test-Path -LiteralPath $lock -PathType Leaf)) {
        & $npm ci
        if ($LASTEXITCODE -ne 0) {
            Pop-Location
            Fail '依赖安装未通过。开发者工具不会打开。'
        }
    }
    & $npm run test:wechat
    $testCode = $LASTEXITCODE
    Pop-Location
    if ($testCode -ne 0) { Fail '小程序测试未通过。开发者工具不会打开。' }
    Write-Output '小程序测试已通过。'
}

if ($SkipDevTools) {
    Write-Output '已按参数跳过微信开发者工具。'
    exit 0
}

# An empty SCB_DEVTOOLS_SEARCH skips the install directories. Unset keeps the normal locations.
$cliCandidates = @($env:WECHAT_DEVTOOLS_CLI)
if ($null -eq $env:SCB_DEVTOOLS_SEARCH) {
    $cliCandidates += @(
        "${env:ProgramFiles(x86)}\Tencent\微信web开发者工具\cli.bat",
        "${env:ProgramFiles(x86)}\微信web开发者工具\cli.bat",
        "$env:ProgramFiles\Tencent\微信web开发者工具\cli.bat",
        "$env:ProgramFiles\微信web开发者工具\cli.bat"
    )
} else {
    $cliCandidates += @($env:SCB_DEVTOOLS_SEARCH -split ';' | Where-Object { $_ })
}
$cliCandidates = @($cliCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) })
$cli = $cliCandidates | Select-Object -First 1
$project = [IO.Path]::Combine($destFull, 'apps', 'wechat')
if (-not $cli) {
    Write-Host '未找到微信开发者工具 cli.bat。'
    Write-Host "请在开发者工具中导入：$project"
    Write-Host '静态页面截图不能代替开发者工具编译或真机验收。'
    exit 2
}

Write-Output "打开微信开发者工具：$project"
Receive-Native -Executable $cli -ArgumentList @('open', '--project', $project)
if ($LASTEXITCODE -ne 0) { Fail '微信开发者工具未能打开项目。请查看工具里的提示。' }
Write-Output '工具会自行编译。编译结果以开发者工具为准。本脚本不能代替模拟器点击或真机验收。'
Write-Output '接口仍是 https://basketball.playhubs.cn 。只浏览，不要登录或提交数据。'
