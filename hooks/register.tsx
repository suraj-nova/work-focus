import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Focus, Hero } from '../types'
import { BRAILLE_IDLE, BRAILLE_WORK } from './braille'
import type { BrailleFrame } from './braille'
import { BLINK_DOTS, BLINK_PNG, STILL_DOTS, STILL_PNG } from './blink'
import { IDLE, WORK } from './frames'
import { HEROES } from './heroes'

const focus = atom({ plugin: 'work-focus', key: 'focus' } as const, { fr: null, ticket: null, task: null })
// How many of the session's subagents are running now; counted on a timer, so a background one shows too.
const agents = atom({ plugin: 'work-focus', key: 'agents' } as const, 0)
const AGENT_POLL_MS = 3000

// The Marvel hero drawn in Clawd's place, once a prompt names one; naming Clawd brings him back.
const hero = atom({ plugin: 'work-focus', key: 'hero' } as const, null as Hero | null)
const HERO_NAMES: [RegExp, Hero | null][] = [
  [/\b(iron[\s-]?man|tony stark)\b/i, 'ironman'],
  [/\b(captain[\s-]?america|steve rogers)\b/i, 'cap'],
  [/\bthor\b/i, 'thor'],
  [/\b(hulk|bruce banner)\b/i, 'hulk'],
  [/\bclawd\b/i, null],
]

// The hero (or Clawd, as null) named last in the prompt; undefined when it names none.
function heroOf(prompt: string): Hero | null | undefined {
  let found: { at: number, who: Hero | null } | undefined
  for (const [pattern, who] of HERO_NAMES) {
    for (const m of prompt.matchAll(new RegExp(pattern.source, 'gi'))) {
      if (found === undefined || m.index >= found.at) {
        found = { at: m.index, who }
      }
    }
  }
  return found?.who
}
const RUNNING = new Set(['pending', 'running'])

// Milliseconds since the session started, in steps of one animation tick; each step redraws Clawd.
const clock = atom({ plugin: 'work-focus', key: 'clock' } as const, 0)
const TICK_MS = 67
// The clock time the session last went idle; null while a turn or a background agent runs or a prompt waits.
const idleSince = atom({ plugin: 'work-focus', key: 'idleSince' } as const, null as number | null)
// After this long idle Clawd stops playing and stands still, blinking now and then while he waits for work.
const RESTING_AFTER_MS = 5 * 60 * 1000
const BLINK_EVERY_MS = 4000
const BLINK_MS = 200
// Clawd's picture box: two rows, as wide as the GIFs' crop keeps him in proportion.
const CLAWD_COLUMNS = 6
const CLAWD_ROWS = 2

// Whether this session's terminal draws pictures: pictures forced on (as in herdr, which Claude Code would otherwise
// refuse), or Claude Code started straight in Ghostty or kitty. Read once at session start.
let terminalDrawsPictures = false

async function readTerminalPictures($: EngineInterface): Promise<boolean> {
  const program = (await $.env.get('TERM_PROGRAM'))?.toLowerCase()
  // VS Code's terminal cannot draw them: forced on there (inherited from a herdr shell), it prints placeholders.
  if (program === 'vscode') {
    return false
  }
  const forced = await $.env.get('CLAUDE_CODE_FORCE_TERMINAL_IMAGES')
  if (forced !== undefined && forced !== '' && forced !== '0' && forced.toLowerCase() !== 'false') {
    return true
  }
  return program === 'ghostty' || (await $.env.get('KITTY_WINDOW_ID')) !== undefined
}

// The frame of a film shown at this time, each frame held for its own length.
function frameAt<F extends { ms: number }>(film: F[], ms: number): F | undefined {
  const total = film.reduce((sum, f) => sum + f.ms, 0)
  let left = total > 0 ? ms % total : 0
  for (const f of film) {
    if (left < f.ms) {
      return f
    }
    left -= f.ms
  }
  return film[0]
}

// Tools that only look things up; what they name is not the work.
const LOOK_ONLY = new Set(['Read', 'Grep', 'Glob', 'ToolSearch', 'ListAgents', 'SendMessage'])
// Shell commands that talk to other panes or keep notes: the FRs they name are other work.
const ABOUT_OTHERS = /\b(herdr|memo)\b/

// True when a tool call says something about this session's own work.
function namesOwnWork(tool: string, input: unknown): boolean {
  if (LOOK_ONLY.has(tool)) {
    return false
  }
  const command = (input as { command?: unknown } | null)?.command
  return !(tool === 'Bash' && typeof command === 'string' && ABOUT_OTHERS.test(command))
}
const FR = /\b(CLOUD|VISTA|APP|CA|FW)-FR-(\d+)\b/gi
const TICKET = /\bMDT-(\d{3,6})\b/gi
// A prompt shorter than this (yes, ok, go ahead) names no task.
const MIN_TASK_CHARS = 12
const MAX_TASK_CHARS = 40


function last(text: string, pattern: RegExp, format: (m: RegExpExecArray) => string): string | null {
  let found: string | null = null
  for (const m of text.matchAll(pattern)) {
    found = format(m as RegExpExecArray)
  }
  return found
}

// The first line of a prompt that asks for work, cut short; null for a short answer or a slash command.
function taskOf(prompt: string): string | null {
  const line = prompt.trim().split('\n')[0]?.trim() ?? ''
  if (line.length < MIN_TASK_CHARS || line.startsWith('/') || line.startsWith('<')) {
    return null
  }
  return line.length > MAX_TASK_CHARS ? `${line.slice(0, MAX_TASK_CHARS - 1)}…` : line
}

function seen(text: string, was: Focus, prompt?: string): Focus {
  return {
    fr: last(text, FR, m => `${(m[1] ?? '').toUpperCase()}-FR-${m[2]}`) ?? was.fr,
    ticket: last(text, TICKET, m => `MDT-${m[1]}`) ?? was.ticket,
    task: (prompt === undefined ? null : taskOf(prompt)) ?? was.task ?? null,
  }
}

// The FR and ticket when there are any, else the last task asked for.
function label(f: Focus): string | undefined {
  const parts = [f.fr, f.ticket].filter(Boolean)
  return parts.length ? parts.join(' · ') : (f.task ?? undefined)
}

async function note($: EngineInterface, text: string, prompt?: string): Promise<void> {
  const was = await read($, focus)
  const now = seen(text, was, prompt)
  if (now.fr !== was.fr || now.ticket !== was.ticket || now.task !== (was.task ?? null)) {
    await update($, focus, () => now, { lasts: 'transcript' })
  }
}

// A session that has seen nothing yet (just installed, or restarted) reads the work from its recent messages.
async function catchUp($: EngineInterface): Promise<void> {
  const was = await read($, focus)
  // A cleared line stays empty until new work is named, even across a restart.
  if (was.cleared === true || was.fr !== null || was.ticket !== null || (was.task ?? null) !== null) {
    return
  }
  const rows = await $.session.messages({ last: 300 })
  if ('deny' in rows) {
    return
  }
  const asked = rows.map(row =>
    JSON.stringify([
      row.role === 'user' ? row.text : '',
      (row.toolUses ?? []).filter(use => namesOwnWork(use.tool, use.input)).map(use => use.input),
    ]),
  )
  const prompts = rows.filter(row => row.role === 'user').map(row => row.text)
  const lastTask = prompts.reverse().find(text => taskOf(text) !== null)
  await note($, asked.join('\n'), lastTask)
}

async function countAgents($: EngineInterface): Promise<void> {
  const list = await $.agent.list()
  const running = list.filter(agent => RUNNING.has(agent.status)).length
  if (running !== (await read($, agents))) {
    await update($, agents, () => running)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // An unreadable environment means braille, never a failed start.
    terminalDrawsPictures = await readTerminalPictures($).catch(() => false)
    await catchUp($)
    $.clock.every(AGENT_POLL_MS, () => countAgents($))
    $.clock.every(TICK_MS, () => update($, clock, ms => ms + TICK_MS))
    await $.command.register({ name: 'focus-clear', description: 'Clear the FR, ticket and task the work-focus line shows' })
    return started
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'focus-clear' }, async $ => {
    await update($, focus, () => ({ fr: null, ticket: null, task: null, cleared: true }), { lasts: 'transcript' })
    return { text: 'work-focus cleared: it shows new work once a prompt or tool call names it.' }
  })

  // Notes when the session goes idle, for how long Clawd has been waiting; it only watches.
  on('session.state', async ($, e, next) => {
    const now = await read($, clock)
    await update($, idleSince, was => (e.status === 'idle' ? (was ?? now) : null))
    return next(e)
  }).catch(($, e, next) => next(e))

  // A failure here must never stop the prompt or the tool call.
  on('prompt.submit', async ($, e, next) => {
    await note($, e.text, e.text)
    const who = heroOf(e.text)
    if (who !== undefined && who !== (await read($, hero))) {
      await update($, hero, () => who, { lasts: 'transcript' })
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    // A subagent's calls read around the work it was given; only the main session's name the pane's work.
    if (e.agentId === undefined && namesOwnWork(e.tool, e)) {
      await note($, JSON.stringify(e))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Under the hint line (the permission mode, such as auto mode): Clawd, at the laptop while Claude works and playing
  // football while idle, and the work at its right.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    const text = label(await read($, focus))
    const { Box, Text, Image } = $.ui.resolve(e)
    const running = await read($, agents)
    const typing = e.props.isWorking || running > 0
    const state = running > 0 ? `working… (${running} agent${running === 1 ? '' : 's'})` : 'working…'
    const ms = await read($, clock)
    // The desktop app always draws the GIF's own frames, and so does a terminal known to draw pictures. Any other
    // terminal, VS Code and the mobile apps get Clawd in braille dots, which every surface draws.
    const picture = e.surface === 'desktop' || (e.surface === 'terminal' && terminalDrawsPictures)
    // Idle for a while: Clawd stands still and blinks; otherwise he plays the laptop or the football film.
    const since = await read($, idleSince)
    const resting = !typing && since !== null && ms - since >= RESTING_AFTER_MS
    const blinking = resting && (ms - since) % BLINK_EVERY_MS < BLINK_MS
    // A named hero plays his move all the time in Clawd's place.
    const who = await read($, hero)
    const film = who === null ? undefined : HEROES[who]
    const png = film !== undefined
      ? frameAt(film.png, ms)?.png
      : resting ? (blinking ? BLINK_PNG : STILL_PNG) : frameAt(typing ? WORK : IDLE, ms)?.png
    const dots: BrailleFrame | undefined = film !== undefined
      ? frameAt(film.dots, ms)
      : resting
        ? { rows: blinking ? BLINK_DOTS : STILL_DOTS, ms: BLINK_MS }
        : frameAt(typing ? BRAILLE_WORK : BRAILLE_IDLE, ms)
    const clawd = picture && png !== undefined
      ? <Image key="clawd" source={{ png }} columns={CLAWD_COLUMNS} rows={CLAWD_ROWS} alt={who ?? 'Clawd'} />
      : (
        <Box flexDirection="column">
          {(dots?.rows ?? []).map((runs, y) => (
            <Box key={String(y)}>
              {runs.map(([dot, color], i) => <Text key={String(i)} color={color ?? undefined}>{dot}</Text>)}
            </Box>
          ))}
        </Box>
      )
    return (
      <Box flexDirection="column">
        {await next(e)}
        <Box flexDirection="column" alignItems="flex-end">
          <Box gap={1} alignItems="flex-end">
            {clawd}
            <Box flexDirection="column">
              <Text bold>{text ?? 'no task yet'}</Text>
              <Text dimColor>{typing ? state : resting ? 'waiting for work…' : 'bored…'}</Text>
            </Box>
          </Box>
        </Box>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
