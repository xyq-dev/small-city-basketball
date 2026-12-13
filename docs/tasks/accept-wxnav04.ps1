# WXNAV04 一键验收。请双击同目录的 accept-wxnav04.cmd。
# 只把 PR #72 的任务分支拉到独立目录，不改 D:\Projects\small-city-basketball 的工作区。
# 不强制覆盖、不合并 main、不删除分支、不部署。
$ErrorActionPreference = 'Stop'
if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {
    $PSNativeCommandUseErrorActionPreference = $false
}
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$source = 'D:\Projects\small-city-basketball'
$dest = 'D:\Projects\small-city-basketball-pr72-accept'
$branch = 'cursor/ps-r2-redesign-74f3'
$remoteUrl = 'https://github.com/xyq-dev/small-city-basketball.git'

function Fail([string]$Message) {
    Write-Host $Message -ForegroundColor Red
    exit 1
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail '未找到 git。' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail '未找到 Node.js。需要 22 或更高版本。' }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail '未找到 npm。' }
$nodeMajor = [int](& node -p "Number(process.versions.node.split('.')[0])")
if ($nodeMajor -lt 22) { Fail "Node.js 版本过低：$nodeMajor。需要 22 或更高版本。" }

if (Test-Path -LiteralPath $dest) {
    if (-not (Test-Path -LiteralPath (Join-Path $dest '.git'))) {
        Fail "验收目录已存在但不是 Git 仓库，已停止：$dest"
    }
    $dirty = git -C $dest status --porcelain
    if ($LASTEXITCODE -ne 0) { Fail '无法读取验收目录状态，已停止。' }
    if ($dirty) { Fail "验收目录有未提交修改，已停止，不会覆盖：$dest" }
} elseif (Test-Path -LiteralPath (Join-Path $source '.git')) {
    git clone --no-local $source $dest
    if ($LASTEXITCODE -ne 0) { Fail '从本地仓库复制验收目录失败，已停止。原目录未改动。' }
} else {
    git clone $remoteUrl $dest
    if ($LASTEXITCODE -ne 0) { Fail '克隆仓库失败，已停止。' }
}

git -C $dest fetch origin $branch
if ($LASTEXITCODE -ne 0) { Fail '拉取任务分支失败，已停止，没有覆盖已有修改。' }

git -C $dest show-ref --verify --quiet "refs/heads/$branch"
if ($LASTEXITCODE -eq 0) {
    git -C $dest switch $branch
    if ($LASTEXITCODE -ne 0) { Fail '无法切换到验收目录里的任务分支，已停止。' }
    git -C $dest merge --ff-only "origin/$branch"
    if ($LASTEXITCODE -ne 0) { Fail '验收目录的任务分支不能快进，已停止，没有覆盖。' }
} else {
    git -C $dest switch --detach "origin/$branch"
    if ($LASTEXITCODE -ne 0) { Fail '无法检出远端任务分支，已停止。' }
    git -C $dest switch -c $branch
    if ($LASTEXITCODE -ne 0) { Fail '无法在验收目录创建任务分支，已停止。' }
}

$sha = (git -C $dest rev-parse HEAD).Trim()
$remoteSha = (git -C $dest rev-parse "origin/$branch").Trim()
if ($sha -ne $remoteSha) { Fail "版本不一致。验收目录 $sha ，远端 $remoteSha 。已停止。" }
Write-Host "验收提交 $sha"

$navPath = Join-Path $dest 'apps\wechat\components\navigation\index.js'
$nav = Get-Content -LiteralPath $navPath -Raw -Encoding UTF8
foreach ($label in @('首页', '赛事', '直播', '我的')) {
    if ($nav -notlike "*label: '$label'*") { Fail "底栏缺少 $label" }
}
if ($nav -match "label: '同城'" -or $nav -match "label: '球队'") { Fail '底栏仍包含同城或球队。' }

Push-Location $dest
try {
    npm run test:wechat
    if ($LASTEXITCODE -ne 0) { Fail '小程序测试未通过。开发者工具不会打开。' }
} finally {
    Pop-Location
}

$candidates = @(
    $env:WECHAT_DEVTOOLS_CLI,
    "${env:ProgramFiles(x86)}\Tencent\微信web开发者工具\cli.bat",
    "${env:ProgramFiles(x86)}\微信web开发者工具\cli.bat",
    "$env:ProgramFiles\Tencent\微信web开发者工具\cli.bat",
    "$env:ProgramFiles\微信web开发者工具\cli.bat"
) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) }
$cli = $candidates | Select-Object -First 1
$project = Join-Path $dest 'apps\wechat'
if (-not $cli) {
    Write-Host "测试已通过。未找到微信开发者工具 cli.bat。"
    Write-Host "请在开发者工具中导入：$project"
    exit 1
}

Write-Host "打开微信开发者工具：$project"
& $cli open --project $project
if ($LASTEXITCODE -ne 0) { Fail '微信开发者工具未能打开项目。请查看工具里的提示。' }
Write-Host '工具会自行编译。编译结果以开发者工具为准。本脚本不能代替模拟器点击或真机验收。'
Write-Host '接口仍是 https://basketball.playhubs.cn 。只浏览，不要登录或提交数据。'
