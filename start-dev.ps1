$ErrorActionPreference = 'Stop'

$projectId = 'ai-gateway'
$projectTitle = 'AI Gateway'
$windowName = 'local-dev'
$stateDirectory = Join-Path $env:LOCALAPPDATA 'LocalDevTerminal'
$statePath = Join-Path $stateDirectory 'tabs.json'

function Get-LiveDevTabs {
    param([object[]]$Tabs)

    foreach ($tab in $Tabs) {
        $registrationPath = Join-Path $stateDirectory ($tab.Token + '.json')
        if (-not (Test-Path -LiteralPath $registrationPath)) {
            continue
        }

        try {
            $registration = Get-Content -LiteralPath $registrationPath -Raw | ConvertFrom-Json
            $process = Get-Process -Id $registration.ProcessId -ErrorAction Stop
            if ($process.StartTime.ToUniversalTime().Ticks -eq $registration.StartTimeTicks) {
                $tab
            }
        } catch {
            # A closed tab or a partially written registration is no longer live.
        }
    }
}

function Stop-DevProcessTree {
    param([int]$ProcessId, [long]$StartTimeTicks)

    $rootProcess = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if ($null -eq $rootProcess -or $rootProcess.StartTime.ToUniversalTime().Ticks -ne $StartTimeTicks) {
        return
    }
    if ($ProcessId -eq $PID) {
        throw 'Refusing to stop the current launcher process.'
    }

    # Capture descendants before stopping parents, so go/bun/java children cannot be orphaned.
    $processTree = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()
    $processTree.Add($rootProcess)
    for ($index = 0; $index -lt $processTree.Count; $index++) {
        $parent = $processTree[$index]
        if ($parent.HasExited) { continue }
        foreach ($child in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($parent.Id)")) {
            $childProcess = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
            if ($null -ne $childProcess -and $childProcess.StartTime -ge $parent.StartTime) {
                $processTree.Add($childProcess)
            }
        }
    }

    # Stop parents first: killing Maven first can let its shell advance to java -jar.
    $knownProcesses = [System.Collections.Generic.HashSet[string]]::new()
    foreach ($process in $processTree) {
        $null = $process.Handle
        $null = $knownProcesses.Add("$($process.Id):$($process.StartTime.ToUniversalTime().Ticks)")
    }
    for ($index = 0; $index -lt $processTree.Count; $index++) {
        $process = $processTree[$index]
        if (-not $process.HasExited) {
            $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.Id)"
            $current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
            if ($null -ne $owner -and $null -ne $current -and
                $current.StartTime.ToUniversalTime().Ticks -eq $process.StartTime.ToUniversalTime().Ticks) {
                $result = Invoke-CimMethod -InputObject $owner -MethodName Terminate -Arguments @{ Reason = [uint32]0 }
                if ($result.ReturnValue -ne 0 -and -not $process.HasExited) {
                    throw "Could not stop development process $($process.Id) (code $($result.ReturnValue))."
                }
            }
        }
        if (-not $process.WaitForExit(10000)) {
            throw "Timed out waiting for development process $($process.Id) to stop."
        }

        # Include children born after the first snapshot, but exclude a reused parent's PID.
        foreach ($child in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($process.Id)")) {
            $childProcess = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
            if ($null -eq $childProcess) { continue }
            $childStart = $childProcess.StartTime.ToUniversalTime().Ticks
            if ($childStart -ge $process.StartTime.ToUniversalTime().Ticks -and
                $childStart -le $process.ExitTime.ToUniversalTime().Ticks -and
                $knownProcesses.Add("$($childProcess.Id):$childStart")) {
                $null = $childProcess.Handle
                $processTree.Add($childProcess)
            }
        }
    }
}

function Invoke-DevTerminal {
    param([string[]]$TerminalArguments)

    & wt.exe @TerminalArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Windows Terminal exited with code $LASTEXITCODE."
    }
}

$launchMutex = $null
$lockHeld = $false
try {
    Get-Command wt.exe -CommandType Application -ErrorAction Stop | Out-Null
    $shell = (Get-Command powershell.exe -CommandType Application -ErrorAction Stop).Source
    $launchMutex = [System.Threading.Mutex]::new($false, 'Local\AIGatewayCasdoorDevLauncher')
    try {
        try {
            $lockHeld = $launchMutex.WaitOne(30000)
        } catch [System.Threading.AbandonedMutexException] {
            $lockHeld = $true
        }
        if (-not $lockHeld) {
            throw 'Another development launcher is still busy. Try again shortly.'
        }

        # A terminated shell can leave an exited pane behind under Terminal's default profile.
        # Keep the close policy local to these development tabs.
        $terminalProfile = '{c38eaa85-8243-5b4b-9c3e-a0812aac2057}'
        $fragmentDirectory = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows Terminal\Fragments\LocalDevTerminal'
        $fragmentPath = Join-Path $fragmentDirectory 'local-dev.json'
        $fragment = @{ profiles = @(@{
            guid = $terminalProfile
            name = 'Local Development'
            commandline = $shell
            closeOnExit = 'always'
            hidden = $true
        }) } | ConvertTo-Json -Depth 4
        if (-not (Test-Path -LiteralPath $fragmentPath) -or
            (Get-Content -LiteralPath $fragmentPath -Raw).Trim() -ne $fragment.Trim()) {
            New-Item -ItemType Directory -Path $fragmentDirectory -Force | Out-Null
            [IO.File]::WriteAllText($fragmentPath, $fragment, [Text.UTF8Encoding]::new($false))
            # Terminal watches settings.json, not fragment files. Touch it to reload profiles.
            foreach ($settingsFile in @(
                'Packages\Microsoft.WindowsTerminal_8wekyb3d8bbwe\LocalState\settings.json',
                'Packages\Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe\LocalState\settings.json',
                'Microsoft\Windows Terminal\settings.json'
            )) {
                $settingsPath = Join-Path $env:LOCALAPPDATA $settingsFile
                if (Test-Path -LiteralPath $settingsPath) {
                    [IO.File]::SetLastWriteTimeUtc($settingsPath, [DateTime]::UtcNow)
                }
            }
            Start-Sleep -Seconds 1
        }

        New-Item -ItemType Directory -Path $stateDirectory -Force | Out-Null
        $tabs = [System.Collections.Generic.List[object]]::new()
        if (Test-Path -LiteralPath $statePath) {
            $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
            foreach ($tab in @(Get-LiveDevTabs -Tabs @($state.Tabs))) {
                $tabs.Add($tab)
            }
        }

        $services = @(
            @{ Id = "$projectId-backend"; Title = "$projectTitle Backend"; Directory = $PSScriptRoot; Command = 'go run .'; Executable = 'go.exe' },
            @{ Id = "$projectId-frontend"; Title = "$projectTitle Frontend"; Directory = (Join-Path $PSScriptRoot 'web'); Command = 'bun dev'; Executable = 'bun.exe' }
        )
        $pendingServices = $services
        foreach ($service in $pendingServices) {
            Get-Command $service.Executable -CommandType Application -ErrorAction Stop | Out-Null
            if (-not (Test-Path -LiteralPath $service.Directory -PathType Container)) {
                throw "Service directory missing: $($service.Directory)"
            }
            if ($service.Id -eq 'ai-gateway-backend' -and -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'web/dist/index.html'))) {
                throw 'Frontend build missing. Run bun install and bun run build in web/ before starting the Go backend.'
            }
        }

        $serviceIds = @($services | ForEach-Object { $_.Id })
        $restartingTabs = @($tabs | Where-Object { $_.Id -in $serviceIds })
        foreach ($tab in $restartingTabs) {
            $registrationPath = Join-Path $stateDirectory ($tab.Token + '.json')
            $registration = Get-Content -LiteralPath $registrationPath -Raw | ConvertFrom-Json
            Write-Host "Restarting $($tab.Id)..."
            Stop-DevProcessTree -ProcessId $registration.ProcessId -StartTimeTicks $registration.StartTimeTicks
            $tabs.Remove($tab) | Out-Null
            Remove-Item -LiteralPath $registrationPath -Force
            @{ Tabs = @($tabs.ToArray()) } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $statePath -Encoding UTF8
        }
        if ($restartingTabs.Count -gt 0) {
            Start-Sleep -Milliseconds 300
        }

        $terminalArgs = [System.Collections.Generic.List[string]]::new()
        $terminalArgs.AddRange([string[]]@('-w', $windowName))
        $pendingTabs = [System.Collections.Generic.List[object]]::new()
        foreach ($service in $pendingServices) {
            # Always append, including when Terminal's newTabPosition is afterCurrentTab.
            if ($tabs.Count -gt 0) {
                $terminalArgs.AddRange([string[]]@('focus-tab', '-t', [string]($tabs.Count - 1), ';'))
            }

            $tab = [pscustomobject]@{ Id = $service.Id; Token = [guid]::NewGuid().ToString('N') }
            $registrationPath = (Join-Path $stateDirectory ($tab.Token + '.json')).Replace("'", "''")
            $command = @"
`$ErrorActionPreference = 'Stop'
`$process = Get-Process -Id `$PID
@{ ProcessId = `$PID; StartTimeTicks = `$process.StartTime.ToUniversalTime().Ticks } |
    ConvertTo-Json | Set-Content -LiteralPath '$registrationPath' -Encoding UTF8
$($service.Command)
"@
            # Encoding keeps quotes and command separators intact through wt.exe.
            $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
            $terminalArgs.AddRange([string[]]@(
                'new-tab', '--profile', $terminalProfile, '--title', $service.Title, '--suppressApplicationTitle',
                '-d', $service.Directory,
                $shell, '-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', $encodedCommand,
                ';'
            ))
            $tabs.Add($tab)
            $pendingTabs.Add($tab)
        }

        if ($pendingTabs.Count -gt 0) {
            # Persist pending tabs so a later launch can recover after an interrupted launch.
            @{ Tabs = @($tabs.ToArray()) } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $statePath -Encoding UTF8
            $terminalArgs.RemoveAt($terminalArgs.Count - 1)
            Invoke-DevTerminal -TerminalArguments $terminalArgs.ToArray()

            $deadline = [DateTime]::UtcNow.AddSeconds(15)
            while (@(Get-LiveDevTabs -Tabs $pendingTabs.ToArray()).Count -ne $pendingTabs.Count) {
                if ([DateTime]::UtcNow -ge $deadline) {
                    throw 'Timed out waiting for development tabs to open. Run this script again to retry.'
                }
                Start-Sleep -Milliseconds 100
            }
        }

        # Keep each service in its own tab. Moving panes to sort tabs can leave
        # tab titles and the saved process order referring to different services.
        @{ Tabs = @($tabs.ToArray()) } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $statePath -Encoding UTF8
    } finally {
        if ($lockHeld) {
            $launchMutex.ReleaseMutex()
        }
    }
} catch {
    Write-Host $_ -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
} finally {
    if ($null -ne $launchMutex) {
        $launchMutex.Dispose()
    }
}
