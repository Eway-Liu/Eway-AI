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
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, expect, it, vi } from 'vitest'

import { buildCodexSetupScript } from '../codex-setup'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
  localStorage.clear()
  vi.unstubAllEnvs()
})

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'new-api-codex-test-'))
  directories.push(directory)
  const configDir = join(directory, 'custom codex home')
  const scriptPath = join(directory, 'setup.sh')
  const model = 'model-"quoted"-\'$(touch injected)-中文'
  const token = "sk-test-'$(touch injected)-`echo secret`"
  localStorage.setItem(
    'status',
    JSON.stringify({ server_address: 'https://gateway.example/prefix/v1/' })
  )
  writeFileSync(
    scriptPath,
    buildCodexSetupScript(token, model, [model], 'unix')
  )
  return { directory, configDir, scriptPath, model, token }
}

it('runs Bash with literal credentials and model names, uses CODEX_HOME and restricts file permissions', () => {
  const f = fixture()
  const result = spawnSync('/bin/bash', [f.scriptPath], {
    cwd: f.directory,
    env: { ...process.env, CODEX_HOME: f.configDir },
    encoding: 'utf8',
  })
  expect(result.status, result.stderr).toBe(0)
  const config = readFileSync(join(f.configDir, 'config.toml'), 'utf8')
  expect(config).toContain(`model = ${JSON.stringify(f.model)}`)
  expect(config).toContain('base_url = "https://gateway.example/prefix/v1"')
  expect(config).toContain('wire_api = "responses"')
  expect(config).toContain('requires_openai_auth = true')
  expect(config).toContain('cli_auth_credentials_store = "file"')
  expect(
    JSON.parse(readFileSync(join(f.configDir, 'auth.json'), 'utf8'))
  ).toEqual({
    auth_mode: 'apikey',
    OPENAI_API_KEY: f.token,
  })
  expect(readdirSync(f.directory)).not.toContain('injected')
  expect(result.stdout + result.stderr).not.toContain(f.token)
  for (const name of ['config.toml', 'auth.json']) {
    expect(statSync(join(f.configDir, name)).mode & 0o777).toBe(0o600)
  }
})

it('keeps separate private backups of both original files on repeated runs', () => {
  const f = fixture()
  mkdirSync(f.configDir)
  writeFileSync(join(f.configDir, 'config.toml'), 'original config')
  writeFileSync(join(f.configDir, 'auth.json'), 'original auth')
  for (let run = 0; run < 2; run++) {
    const result = spawnSync('/bin/bash', [f.scriptPath], {
      env: { ...process.env, CODEX_HOME: f.configDir },
    })
    expect(result.status, result.stderr.toString()).toBe(0)
  }
  const backups = readdirSync(f.configDir).filter((name) =>
    name.startsWith('.new-api-backup-')
  )
  expect(backups).toHaveLength(2)
  const original =
    backups.find(
      (name) =>
        readFileSync(join(f.configDir, name, 'config.toml'), 'utf8') ===
        'original config'
    ) ?? ''
  expect(original).not.toBe('')
  expect(readFileSync(join(f.configDir, original, 'auth.json'), 'utf8')).toBe(
    'original auth'
  )
  expect(statSync(join(f.configDir, original)).mode & 0o777).toBe(0o700)
  expect(statSync(join(f.configDir, original, 'auth.json')).mode & 0o777).toBe(
    0o600
  )
  expect(readdirSync(join(f.configDir, original))).toEqual([
    'auth.json',
    'config.toml',
  ])
})

it('restores both originals if installing the second file fails', () => {
  const f = fixture()
  mkdirSync(f.configDir)
  writeFileSync(join(f.configDir, 'config.toml'), 'original config')
  writeFileSync(join(f.configDir, 'auth.json'), 'original auth')
  const bin = join(f.directory, 'bin')
  mkdirSync(bin)
  writeFileSync(
    join(bin, 'mv'),
    '#!/bin/bash\ncase "$3" in */auth.json) exit 1;; esac\nexec /bin/mv "$@"\n',
    { mode: 0o700 }
  )
  const result = spawnSync('/bin/bash', [f.scriptPath], {
    env: {
      ...process.env,
      CODEX_HOME: f.configDir,
      PATH: `${bin}:${process.env.PATH}`,
    },
    encoding: 'utf8',
  })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Codex setup failed')
  expect(readFileSync(join(f.configDir, 'config.toml'), 'utf8')).toBe(
    'original config'
  )
  expect(readFileSync(join(f.configDir, 'auth.json'), 'utf8')).toBe(
    'original auth'
  )
  expect(result.stdout + result.stderr).not.toContain(f.token)
})

it.each(['config.toml', 'auth.json'])(
  'refuses a symlink at %s without changing its target',
  (name) => {
    const f = fixture()
    mkdirSync(f.configDir)
    const target = join(f.directory, 'unrelated-file')
    writeFileSync(target, 'keep me')
    symlinkSync(target, join(f.configDir, name))
    const result = spawnSync('/bin/bash', [f.scriptPath], {
      env: { ...process.env, CODEX_HOME: f.configDir },
    })
    expect(result.status).toBe(1)
    expect(readFileSync(target, 'utf8')).toBe('keep me')
  }
)

it('encodes PowerShell payloads so quotes and non-ASCII data cannot become commands', () => {
  const f = fixture()
  const script = buildCodexSetupScript(f.token, f.model, [f.model], 'windows')
  const payloads = [...script.matchAll(/FromBase64String\('([^']+)'\)/g)].map(
    (match) => Buffer.from(match[1], 'base64').toString('utf8')
  )
  expect(payloads).toHaveLength(2)
  expect(payloads[0]).toContain(`model = ${JSON.stringify(f.model)}`)
  expect(JSON.parse(payloads[1])).toEqual({
    auth_mode: 'apikey',
    OPENAI_API_KEY: f.token,
  })
  expect(script).not.toContain(f.token)
  expect(script).not.toContain(f.model)
})

it.each([
  'http://gateway.example',
  'https://user:pass@gateway.example',
  'https://gateway.example?token=example',
  'https://gateway.example#fragment',
  'file:///tmp/example',
])('rejects unsafe server address %s', (address) => {
  localStorage.setItem('status', JSON.stringify({ server_address: address }))
  expect(() =>
    buildCodexSetupScript('test-only', 'model', ['model'], 'unix')
  ).toThrow()
})

it('rejects blank or multiline keys and models absent from the token catalog', () => {
  for (const token of ['', ' ', 'sk-test\nvalue']) {
    expect(() =>
      buildCodexSetupScript(token, 'model', ['model'], 'unix')
    ).toThrow('Invalid API key')
  }
  expect(() =>
    buildCodexSetupScript('test-only', 'other', ['model'], 'unix')
  ).toThrow('Please select an available model')
})
