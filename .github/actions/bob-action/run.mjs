import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const { COMMAND, RUNNER_TEMP, BOB_API_KEY, BOB_TEAM_ID, BOB_DEBUG, MCP_TOKEN,
  GITHUB_STEP_SUMMARY, GITHUB_SERVER_URL } = process.env
if (!BOB_API_KEY) throw Error('Set the repository secret BOB_API_KEY')
if (!/^\/bob-(review|summary|triage|scheduled-triage)$/.test(COMMAND)) throw Error('Unknown command')
const pr = COMMAND === '/bob-review' || COMMAND === '/bob-summary'
const read = file => readFileSync(file, 'utf8')
const workspace = mkdtempSync(`${RUNNER_TEMP}/bob-`)
const config = `${workspace}/.bob`

function render() {
  cpSync('.github/commands', `${config}/commands`, { recursive: true })
  const values = JSON.parse(read(`${RUNNER_TEMP}/values.json`))
  const outline = `${RUNNER_TEMP}/base.txt`
  values.BASE_OUTLINE = existsSync(outline) ? read(outline).slice(0, 8000) : ''
  return read(`${config}/commands${COMMAND}.md`)
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    .replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
      if (!Object.hasOwn(values, key)) throw Error('Missing placeholder ' + key)
      return JSON.stringify(values[key])
    })
}

function setupMcp() {
  if (!MCP_TOKEN) throw Error('Missing GitHub token')
  const github = {
    command: '/usr/bin/env',
    args: ['-u', 'BOB_API_KEY', `${RUNNER_TEMP}/github-mcp-server`, 'stdio'],
    alwaysAllow: ['pull_request_read'],
    env: {
      GITHUB_PERSONAL_ACCESS_TOKEN: MCP_TOKEN, GITHUB_HOST: GITHUB_SERVER_URL,
      GITHUB_READ_ONLY: '1', GITHUB_TOOLS: 'pull_request_read'
    }
  }
  writeFileSync(`${config}/mcp.json`, JSON.stringify({ mcpServers: { github } }), { mode: 0o600 })
}

function run() {
  const prompt = render()
  if (pr) setupMcp()
  const args = ['run', '--accept-license', '--trust', '--format', 'json',
    '--mode', pr ? 'agent' : 'ask', '--max-cost', pr ? '2' : '1', '--max-turns', '8',
    '--disable-subagents', '--disable-tool-groups', 'read,execute,edit,browser,skill',
    '--command-security']
  if (!pr) args.push('--disable-mcp')
  if (BOB_TEAM_ID) args.push('--team-id', BOB_TEAM_ID)
  if (BOB_DEBUG === 'true') args.push('--log-level', 'debug')

  // Keep the command, issue fields, API key and tool output out of the logs.
  const proc = spawnSync('bob', args, {
    cwd: workspace, input: prompt, encoding: 'utf8', timeout: 240_000, maxBuffer: 8 * 1024 * 1024,
    env: { HOME: process.env.HOME, PATH: process.env.PATH, CI: 'true', LANG: 'C.UTF-8', BOB_API_KEY }
  })
  if (proc.error) throw proc.error
  let result
  try { result = JSON.parse(proc.stdout) } catch { /* fail below */ }
  if (proc.status !== 0 || result?.type !== 'result' || result.status !== 'success') {
    const diagnostic = proc.stderr + proc.stdout
    const hint = ['team id', 'team-id', 'unauthorized', 'invalid api key', 'forbidden', 'authentication',
      'rate limit', 'insufficient', 'max_cost', 'max_turns', 'unknown option', 'invalid tool group',
      'license', 'timeout', 'not found', 'connection', 'MCP server']
      .find(s => diagnostic.toLowerCase().includes(s.toLowerCase()))
    throw Error('Bob failed, exit ' + proc.status + ', ' + (hint || 'no successful result'))
  }
  const { session_costs, tool_calls } = result.stats
  const report = `Command: ${COMMAND} | Cost: ${session_costs} | Tool calls: ${tool_calls}`
  console.log(report)
  appendFileSync(GITHUB_STEP_SUMMARY, report + '\n')
  if (pr && !(tool_calls > 0)) throw Error('Expected GitHub MCP activity')
  const message = result.last_message?.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1')
  if (!message || message.includes(BOB_API_KEY) || (MCP_TOKEN && message.includes(MCP_TOKEN))) {
    throw Error('Missing or unsafe last_message')
  }
  try { JSON.parse(message) } catch { throw Error('Expected JSON in last_message') }
  writeFileSync(`${RUNNER_TEMP}/message.txt`, message, { mode: 0o600 })
}

try { run() } finally { rmSync(workspace, { recursive: true, force: true }) }
