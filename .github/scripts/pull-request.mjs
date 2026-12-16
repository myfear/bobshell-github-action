import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const { GITHUB_REPOSITORY, GITHUB_EVENT_PATH, RUNNER_TEMP } = process.env
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const { number, pull_request } = read(GITHUB_EVENT_PATH).issue
if (!pull_request || !Number.isSafeInteger(number) || number < 1) throw Error('Expected a PR comment')
const pr = `pulls/${number}`
const values = `${RUNNER_TEMP}/values.json`
const mode = process.argv[2]

function api(path, args = [], body) {
  const output = execFileSync('gh', ['api', `repos/${GITHUB_REPOSITORY}/${path}`, ...args], {
    encoding: 'utf8', input: JSON.stringify(body), maxBuffer: 32 * 1024 * 1024
  })
  return JSON.parse(output)
}

function currentHead() {
  const { head, state } = api(pr)
  if (state !== 'open' || !/^[a-f0-9]{40}$/.test(head.sha)) throw Error('Expected an open PR with a head SHA')
  return head.sha
}

// GitHub's RIGHT side counts context and additions, but skips deletions.
function addedLines(patch) {
  const lines = new Set()
  let right
  for (const row of (patch ?? '').split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
    if (hunk) right = Number(hunk[1])
    else if (row.startsWith('+')) lines.add(right++)
    else if (row.startsWith(' ')) right++
  }
  return lines
}

const text = value => typeof value === 'string' && value.trim().length > 0
const shape = (value, keys) => value && typeof value === 'object' &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))

function inlineComments(notes) {
  if (!Array.isArray(notes) || notes.length > 5) throw Error('Expected up to five comments')
  if (!notes.length) return []
  const files = api(`${pr}/files?per_page=100`, ['--paginate', '--slurp']).flat()
  const added = new Map(files.map(file => [file.filename, addedLines(file.patch)]))
  return notes.map(note => {
    if (!shape(note, ['path', 'line', 'body']) || !text(note.body) ||
        !Number.isSafeInteger(note.line) || note.line < 1 || !added.get(note.path)?.has(note.line)) {
      throw Error('Expected a review note on an added line of a changed file')
    }
    return { ...note, side: 'RIGHT' }
  })
}

function publish() {
  const result = read(`${RUNNER_TEMP}/message.txt`)
  const review = mode === 'review'
  const keys = review ? ['head', 'summary', 'comments'] : ['head', 'summary']
  if (!shape(result, keys) || !text(result.summary)) throw Error('Invalid Bob Shell response')
  const { PR_HEAD } = read(values)
  if (result.head !== PR_HEAD) throw Error('Bob did not report the requested PR head')
  const body = `### Bob Shell ${mode}\n\n${result.summary.trim()}`
  const payload = review
    ? { event: 'COMMENT', commit_id: PR_HEAD, body, comments: inlineComments(result.comments) }
    : { body }
  if (currentHead() !== PR_HEAD) throw Error('The PR changed during analysis. Run the command again.')
  const path = review ? `${pr}/reviews` : `issues/${number}/comments`
  const posted = api(path, ['--method', 'POST', '--input', '-'], payload)
  console.log(posted.html_url)
}

if (mode === 'prepare') {
  writeFileSync(values, JSON.stringify({
    REPOSITORY: GITHUB_REPOSITORY, PULL_REQUEST_NUMBER: number, PR_HEAD: currentHead()
  }))
} else if (mode === 'review' || mode === 'summary') publish()
else throw Error('Expected prepare, review or summary')
