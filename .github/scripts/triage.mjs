import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'

const { GITHUB_REPOSITORY, GITHUB_EVENT_PATH, GITHUB_OUTPUT, RUNNER_TEMP } = process.env
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const issue = read(GITHUB_EVENT_PATH).issue
const valuesFile = `${RUNNER_TEMP}/values.json`
const marker = 'status/needs-triage'

function api(path, args = [], body) {
  const output = execFileSync('gh', ['api', `repos/${GITHUB_REPOSITORY}/${path}`, ...args], {
    encoding: 'utf8', input: JSON.stringify(body), maxBuffer: 32 * 1024 * 1024
  })
  return output && JSON.parse(output)
}
const list = path => api(path, ['--paginate', '--slurp']).flat()
const post = (path, body) => api(path, ['--method', 'POST', '--input', '-'], body)
const marked = item => item.labels.some(label => label.name === marker)
const eligible = item => !item.pull_request && item.state === 'open' &&
  (!item.labels.length || marked(item))

function prepare() {
  const filter = process.env.BOB_TRIAGE_AVAILABLE_LABELS?.trim()
  const allow = filter?.split(',').map(name => name.trim())
  const labels = list('labels?per_page=100').map(label => label.name)
    .filter(name => name !== marker && (!filter || allow.includes(name)))
  if (!labels.length) throw Error('No matching repository labels available')

  const values = { AVAILABLE_LABELS: labels }
  if (issue) {
    values.ISSUE_TITLE = issue.title
    values.ISSUE_BODY = (issue.body ?? '').slice(0, 8000)
  } else {
    const batch = list('issues?state=open&per_page=100').filter(eligible).slice(0, 10)
    values.ISSUES_TO_TRIAGE = batch.map(({ number, title, body }) =>
      ({ number, title, body: (body ?? '').slice(0, 3000) }))
    console.log(`Collected ${batch.length} eligible issues`)
    appendFileSync(GITHUB_OUTPUT, `ready=${batch.length > 0}\n`)
  }
  writeFileSync(valuesFile, JSON.stringify(values))
}

function apply() {
  const { AVAILABLE_LABELS, ISSUES_TO_TRIAGE } = read(valuesFile)
  const result = read(`${RUNNER_TEMP}/message.txt`)
  const rows = issue ? [{ number: issue.number, labels: result }] : result
  const expected = new Set((issue ? [issue] : ISSUES_TO_TRIAGE).map(item => item.number))
  if (!Array.isArray(rows) || rows.length !== expected.size) throw Error('Unexpected issue count')
  for (const { number, labels } of rows) {
    if (!expected.delete(number) || !Array.isArray(labels) || labels.length > 3 ||
        labels.some(name => !AVAILABLE_LABELS.includes(name))) {
      throw Error('Invalid issue number or label selection')
    }
  }
  for (const { number, labels } of rows) {
    const path = `issues/${number}`
    const current = api(path)
    if (!issue && !eligible(current)) continue
    if (labels.length) {
      post(`${path}/labels`, { labels })
      if (marked(current)) api(`${path}/labels/${encodeURIComponent(marker)}`, ['--method', 'DELETE'])
    }
    if (issue) post(`${path}/comments`, {
      body: labels.length ? `Bob applied labels: ${labels.join(', ')}.` : 'Bob found no matching labels.'
    })
    console.log(`Applied ${labels.length} labels to #${number}`)
  }
}

if (process.argv[2] === 'prepare') prepare()
else if (process.argv[2] === 'apply') apply()
else throw Error('Expected prepare or apply')
