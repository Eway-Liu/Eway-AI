/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { getTokenServerAddress } from './api-key-links'

export type CodexSetupPlatform = 'unix' | 'windows'

export function buildCodexSetupScript(
  tokenKey: string,
  model: string,
  models: string[],
  platform: CodexSetupPlatform
): string {
  const apiKey = tokenKey.startsWith('sk-') ? tokenKey : `sk-${tokenKey}`
  if (
    !tokenKey.trim() ||
    [...tokenKey].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
    )
  ) {
    throw new Error('Invalid API key')
  }
  if (!model.trim() || !models.includes(model)) {
    throw new Error('Please select an available model')
  }
  const address = new URL(getTokenServerAddress(models))
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(
    address.hostname
  )
  if (
    (address.protocol !== 'https:' &&
      !(loopback && address.protocol === 'http:')) ||
    address.username ||
    address.password ||
    address.search ||
    address.hash
  ) {
    throw new Error(
      'Use an HTTPS API address without credentials, query parameters or fragments'
    )
  }
  const baseUrl = `${address.href.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`
  const config = [
    `model = ${JSON.stringify(model)}`,
    'model_provider = "new_api"',
    'cli_auth_credentials_store = "file"',
    '',
    '[model_providers.new_api]',
    'name = "New API"',
    `base_url = ${JSON.stringify(baseUrl)}`,
    'wire_api = "responses"',
    'requires_openai_auth = true',
    '',
  ].join('\n')
  const auth = `${JSON.stringify({ auth_mode: 'apikey', OPENAI_API_KEY: apiKey }, null, 2)}\n`

  if (platform === 'windows') {
    // Base64 keeps all interpolated data out of PowerShell syntax, including Unicode.
    const encode = (value: string): string =>
      btoa(
        Array.from(new TextEncoder().encode(value), (byte) =>
          String.fromCharCode(byte)
        ).join('')
      )
    return `# New API - Codex setup. Contains your API key; keep this file private.
$ErrorActionPreference = 'Stop'
$configDir = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.codex'
if ($env:CODEX_HOME) { $configDir = $env:CODEX_HOME }
$backupDir = $null
$installStarted = $false
$files = @('config.toml', 'auth.json')
try {
    $item = Get-Item -Force -LiteralPath $configDir -ErrorAction SilentlyContinue
    if ($null -ne $item) {
        if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Unsafe configuration directory'
        }
    } else {
        [void][IO.Directory]::CreateDirectory($configDir)
    }
    foreach ($name in $files) {
        $target = Join-Path $configDir $name
        $item = Get-Item -Force -LiteralPath $target -ErrorAction SilentlyContinue
        if ($null -ne $item) {
            if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw 'Unsafe configuration file'
            }
        }
    }
    $backupDir = Join-Path $configDir ('.new-api-backup-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($backupDir)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $directoryAcl = New-Object Security.AccessControl.DirectorySecurity
    $directoryAcl.SetAccessRuleProtection($true, $false)
    $directoryAcl.SetOwner($sid)
    $directoryAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    Set-Acl -LiteralPath $backupDir -AclObject $directoryAcl
    $fileAcl = New-Object Security.AccessControl.FileSecurity
    $fileAcl.SetAccessRuleProtection($true, $false)
    $fileAcl.SetOwner($sid)
    $fileAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'Allow'))
    foreach ($name in $files) {
        $target = Join-Path $configDir $name
        if (Test-Path -LiteralPath $target) {
            Copy-Item -LiteralPath $target -Destination (Join-Path $backupDir $name)
            Set-Acl -LiteralPath (Join-Path $backupDir $name) -AclObject $fileAcl
        }
    }
    [IO.File]::WriteAllBytes((Join-Path $backupDir 'config.toml.tmp'), [Convert]::FromBase64String('${encode(config)}'))
    [IO.File]::WriteAllBytes((Join-Path $backupDir 'auth.json.tmp'), [Convert]::FromBase64String('${encode(auth)}'))
    foreach ($name in $files) {
        Set-Acl -LiteralPath (Join-Path $backupDir ($name + '.tmp')) -AclObject $fileAcl
    }
    $installStarted = $true
    foreach ($name in $files) {
        Move-Item -Force -LiteralPath (Join-Path $backupDir ($name + '.tmp')) -Destination (Join-Path $configDir $name)
    }
    $installStarted = $false
    Write-Host "Codex configured. Restart Codex. Backup: $backupDir"
} catch {
    if ($installStarted) {
        foreach ($name in $files) {
            $backup = Join-Path $backupDir $name
            $target = Join-Path $configDir $name
            if (Test-Path -LiteralPath $backup) {
                Copy-Item -Force -LiteralPath $backup -Destination $target
            } elseif (Test-Path -LiteralPath $target) {
                Remove-Item -Force -LiteralPath $target
            }
        }
    }
    Write-Error 'Codex setup failed. Check directory permissions and restore files from .new-api-backup-* if needed.'
    exit 1
} finally {
    if ($backupDir) {
        foreach ($name in $files) {
            $temp = Join-Path $backupDir ($name + '.tmp')
            if (Test-Path -LiteralPath $temp) { Remove-Item -Force -LiteralPath $temp }
        }
    }
}
`
  }

  const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
  return `#!/usr/bin/env bash
# New API - Codex setup. Contains your API key; keep this file private.
set -euo pipefail
umask 077
CONFIG_DIR="\${CODEX_HOME:-\${HOME}/.codex}"
BACKUP_DIR=''
INSTALL_STARTED=0
finish() {
  result=$?
  trap - EXIT
  if [ "$INSTALL_STARTED" = 1 ]; then
    for name in config.toml auth.json; do
      if [ -f "$BACKUP_DIR/$name" ]; then
        cp -p "$BACKUP_DIR/$name" "$CONFIG_DIR/$name" || result=1
      else
        rm -f "$CONFIG_DIR/$name" || result=1
      fi
    done
  fi
  if [ -n "$BACKUP_DIR" ]; then
    rm -f "$BACKUP_DIR/config.toml.tmp" "$BACKUP_DIR/auth.json.tmp"
  fi
  if [ "$result" != 0 ]; then
    printf '%s\\n' 'Codex setup failed. Check permissions and .new-api-backup-* backups.' >&2
  fi
  exit "$result"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [ -L "$CONFIG_DIR" ] || { [ -e "$CONFIG_DIR" ] && [ ! -d "$CONFIG_DIR" ]; }; then
  printf '%s\\n' 'Unsafe configuration directory.' >&2
  exit 1
fi
mkdir -p "$CONFIG_DIR"
for name in config.toml auth.json; do
  target="$CONFIG_DIR/$name"
  if [ -L "$target" ] || { [ -e "$target" ] && [ ! -f "$target" ]; }; then
    printf '%s\\n' 'Unsafe configuration file.' >&2
    exit 1
  fi
done
BACKUP_DIR=$(mktemp -d "$CONFIG_DIR/.new-api-backup-XXXXXXXX")
for name in config.toml auth.json; do
  if [ -f "$CONFIG_DIR/$name" ]; then
    cp "$CONFIG_DIR/$name" "$BACKUP_DIR/$name"
    chmod 600 "$BACKUP_DIR/$name"
  fi
done
printf '%s' ${quote(config)} > "$BACKUP_DIR/config.toml.tmp"
printf '%s' ${quote(auth)} > "$BACKUP_DIR/auth.json.tmp"
chmod 600 "$BACKUP_DIR/config.toml.tmp" "$BACKUP_DIR/auth.json.tmp"
INSTALL_STARTED=1
mv -f "$BACKUP_DIR/config.toml.tmp" "$CONFIG_DIR/config.toml"
mv -f "$BACKUP_DIR/auth.json.tmp" "$CONFIG_DIR/auth.json"
INSTALL_STARTED=0
printf 'Codex configured. Restart Codex. Backup: %s\\n' "$BACKUP_DIR"
`
}
