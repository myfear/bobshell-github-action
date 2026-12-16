import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function run(t, response) {
  const dir = mkdtempSync(join(tmpdir(), 'bob-command-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const values = {
    AVAILABLE_LABELS: ['bug'], ISSUE_TITLE: 'Checkout',
    ISSUE_BODY: 'Issue text with "quotes"\n{{AVAILABLE_LABELS}} and $(false)'
  }
  writeFileSync(join(dir, 'values.json'), JSON.stringify(values))
  // Supply an isolated Bob stand-in. Only the test executable is on PATH.
  writeFileSync(join(dir, 'bob'), `#!${process.execPath}
    const fs = require('node:fs')
    const request = { prompt: fs.readFileSync(0, 'utf8'), args: process.argv.slice(2) }
    fs.writeFileSync('../request.json', JSON.stringify(request))
    console.log(${JSON.stringify(JSON.stringify(response))})
  `, { mode: 0o700 })
  const proc = spawnSync(process.execPath, ['.github/actions/bob-action/run.mjs'], {
    cwd: join(import.meta.dirname, '..'), encoding: 'utf8',
    env: { PATH: dir, HOME: dir, COMMAND: '/bob-triage', BOB_API_KEY: 'test-only-fake',
      GITHUB_STEP_SUMMARY: join(dir, 'summary'), RUNNER_TEMP: dir }
  })
  assert.doesNotMatch(proc.stdout + proc.stderr, /test-only-fake|Issue text/)
  assert.equal(readdirSync(dir).some(name => name.startsWith('bob-')), false)
  return { dir, proc, values }
}

const ok = { type: 'result', status: 'success', stats: { tool_calls: 0, session_costs: 0 },
  last_message: '["bug"]' }

test('triage renders data once, strips front matter and disables MCP', t => {
  const { dir, proc, values } = run(t, ok)
  assert.equal(proc.status, 0, proc.stderr)
  const { prompt, args } = JSON.parse(readFileSync(join(dir, 'request.json')))
  assert.ok(prompt.includes(JSON.stringify(values.ISSUE_BODY)))
  assert.ok(!prompt.includes('description:'))
  assert.ok(args.includes('--disable-mcp') && args.includes('--disable-subagents'))
  assert.ok(args.includes('ask') && args.includes('--max-cost'))
  assert.equal(readFileSync(join(dir, 'message.txt'), 'utf8'), ok.last_message)
})

test('a failed, malformed or sensitive result never reaches the publisher', t => {
  for (const response of [{ ...ok, status: 'error' }, { ...ok, last_message: 'bad json' },
    { ...ok, last_message: '["test-only-fake"]' }]) {
    const { dir, proc } = run(t, response)
    assert.notEqual(proc.status, 0)
    assert.equal(existsSync(join(dir, 'message.txt')), false)
  }
})
