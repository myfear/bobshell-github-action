import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each run sees only the fake gh executable, with a table of GET responses.
function runner(t, script, event, routes) {
  const dir = mkdtempSync(join(tmpdir(), 'bob-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = {
    PATH: dir, RUNNER_TEMP: dir, GITHUB_REPOSITORY: 'test/repo',
    GITHUB_EVENT_PATH: join(dir, 'event'), GITHUB_OUTPUT: join(dir, 'output'),
    BOB_TRIAGE_AVAILABLE_LABELS: 'bug, documentation'
  }
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event))
  writeFileSync(join(dir, 'writes'), '')
  writeFileSync(join(dir, 'gh'), `#!${process.execPath}
    const fs = require('node:fs')
    const [, , command, endpoint, ...args] = process.argv
    const path = endpoint.replace(/^repos\\/test\\/repo\\//, '')
    const routes = JSON.parse(fs.readFileSync('routes'))
    if (command !== 'api') throw Error(command)
    if (args.includes('--method')) {
      const method = args[args.indexOf('--method') + 1]
      const body = method === 'POST' ? JSON.parse(fs.readFileSync(0)) : null
      fs.appendFileSync('writes', JSON.stringify({ method, path, body }) + '\\n')
      console.log('{}')
    } else {
      if (!Object.hasOwn(routes, path)) throw Error(path)
      console.log(JSON.stringify(routes[path]))
    }
  `, { mode: 0o700 })
  return {
    run(mode, message, error) {
      writeFileSync(join(dir, 'routes'), JSON.stringify(routes))
      if (message) writeFileSync(join(dir, 'message.txt'), JSON.stringify(message))
      const file = join(import.meta.dirname, '../.github/scripts', script + '.mjs')
      const result = spawnSync(process.execPath, [file, mode], { cwd: dir, env, encoding: 'utf8' })
      if (!error) return assert.equal(result.status, 0, result.stderr)
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, error)
    },
    values: () => JSON.parse(readFileSync(join(dir, 'values.json'))),
    writes: () => readFileSync(join(dir, 'writes'), 'utf8').split('\n').filter(Boolean).map(JSON.parse)
  }
}

const head = 'a'.repeat(40)
const note = { path: 'src/fee.js', line: 11, body: 'Check the boundary.' }
const review = { head, summary: 'One finding', comments: [note] }

function pull(t) {
  const pr = { state: 'open', head: { sha: head } }
  const file = { filename: note.path, patch: '@@ -10,2 +10,2 @@\n context\n-old\n+new' }
  const job = runner(t, 'pull-request', { issue: { number: 7, pull_request: {} } }, {
    'pulls/7': pr, 'pulls/7/files?per_page=100': [[file]]
  })
  job.run('prepare')
  return { job, pr }
}

test('posts a comment on the added right-side line at the reviewed commit', t => {
  const { job } = pull(t)
  job.run('review', review)
  assert.deepEqual(job.writes(), [{
    method: 'POST', path: 'pulls/7/reviews',
    body: { event: 'COMMENT', commit_id: head, body: '### Bob Shell review\n\nOne finding',
      comments: [{ ...note, side: 'RIGHT' }] }
  }])
})

test('rejects context lines, incorrect reported heads and changed PRs before posting', t => {
  const { job, pr } = pull(t)
  job.run('review', { ...review, comments: [{ ...note, line: 10 }] }, /added line/)
  job.run('review', { ...review, head: 'b'.repeat(40) }, /requested PR head/)
  pr.head.sha = 'c'.repeat(40)
  job.run('review', review, /PR changed/)
  assert.deepEqual(job.writes(), [])
})

test('scheduled triage validates the entire batch and rechecks eligibility before writing', t => {
  const bug = { name: 'bug' }
  const marker = { name: 'status/needs-triage' }
  const first = { number: 1, state: 'open', labels: [] }
  const second = { ...first, number: 2, labels: [marker] }
  const issues = [first, second, { ...first, number: 3, state: 'closed' },
    { ...first, number: 4, pull_request: {} }, { ...first, number: 5, labels: [bug] }]
  const job = runner(t, 'triage', {}, {
    'labels?per_page=100': [[bug, marker, { name: 'question' }]],
    'issues?state=open&per_page=100': [issues], 'issues/1': first, 'issues/2': second
  })
  job.run('prepare')
  assert.deepEqual(job.values().AVAILABLE_LABELS, ['bug'])
  assert.deepEqual(job.values().ISSUES_TO_TRIAGE.map(item => item.number), [1, 2])
  const row = { number: 1, labels: ['bug'] }
  job.run('apply', [row, { number: 2, labels: ['question'] }], /Invalid issue number or label/)
  job.run('apply', [row, { ...row, number: 3 }], /Invalid issue number or label/)
  assert.deepEqual(job.writes(), [])
  first.state = 'closed'
  job.run('apply', [row, { ...row, number: 2 }])
  assert.deepEqual(job.writes(), [
    { method: 'POST', path: 'issues/2/labels', body: { labels: ['bug'] } },
    { method: 'DELETE', path: 'issues/2/labels/status%2Fneeds-triage', body: null }
  ])
})
