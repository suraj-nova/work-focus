import { expect, test } from 'claude-code/testing'

const STATUS = {
  plugin: 'work-focus',
  surface: 'terminal',
  component: 'PromptHint',
  props: { isDraft: false, isWorking: false, hint: '⏵⏵ auto mode on' },
} as const

test('the line under auto mode names the last FR and ticket; look-ups do not change them', async ($, on) => {
  on('tool.call', () => ({ result: {} }))

  await $.tool.call({ tool: 'Bash', command: 'git switch -c test/cloud-fr-800-811-gaps' })
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "test: gaps [MDT-17614]"' })
  await $.tool.call({ tool: 'Read', file_path: '/x/CLOUD-FR-719.yaml' })

  const ui = await $.ui.mount(STATUS)
  expect((await ui.find({ type: 'Text', text: /FR/ }))?.text).toBe('CLOUD-FR-800 · MDT-17614')
  await ui.unmount()
})

test('nothing seen yet shows the icon and no task yet', async $ => {
  const ui = await $.ui.mount(STATUS)
  expect(await ui.find({ type: 'Text', text: /FR|MDT/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /no task yet/ })).toBeDefined()
  await ui.unmount()
})

test('a pane with no FR or ticket shows the task its last prompt asked for', async ($, on) => {
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'draft my daily status for today', toolUses: [] },
      { role: 'user', text: 'yes', toolUses: [] },
    ] as never,
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(STATUS)
  expect((await ui.find({ type: 'Text', text: /daily/ }))?.text).toBe('draft my daily status for today')
  await ui.unmount()
})

test('an idle session shows Clawd playing football, a working one Clawd at the laptop', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'Bash', command: 'echo MDT-17614' })

  const desktop = { ...STATUS, surface: 'desktop' } as const
  const idle = await $.ui.mount(desktop)
  const football = await idle.find({ type: 'Image', key: 'clawd' })
  expect(football?.props.rows).toBe(2)
  expect(await idle.find({ type: 'Text', text: /bored/ })).toBeDefined()
  await idle.unmount()

  const busy = await $.ui.mount({ ...desktop, props: { ...desktop.props, isWorking: true } })
  const laptop = await busy.find({ type: 'Image', key: 'clawd' })
  expect((laptop?.props.source as { png: string }).png).not.toBe((football?.props.source as { png: string }).png)
  expect(await busy.find({ type: 'Text', text: /working/ })).toBeDefined()
  await busy.unmount()
})

test('the terminal, VS Code and mobile show Clawd in braille dots, two rows', async $ => {
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const view = await $.ui.mount({ ...STATUS, surface })
    expect(await view.find({ type: 'Image' })).toBeUndefined()
    expect(await view.find({ type: 'Text', text: /[\u2801-\u28ff]/ })).toBeDefined()
    await view.unmount()
  }
})

test('a restarted session takes the work from its earlier messages', async ($, on) => {
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'take CLOUD-FR-807', toolUses: [] },
      { role: 'assistant', text: '', toolUses: [{ tool: 'Bash', input: { command: 'git commit -m "x [MDT-17565]"' } }] },
      { role: 'assistant', text: '', toolUses: [{ tool: 'Read', input: { file_path: '/x/CLOUD-FR-1.yaml' } }] },
    ] as never,
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(STATUS)
  expect((await ui.find({ type: 'Text', text: /FR/ }))?.text).toBe('CLOUD-FR-807 · MDT-17565')
  await ui.unmount()
})

test('a message to another pane or a memo note does not change the work', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'Bash', command: 'git switch -c test/cloud-fr-807-dominant-trend' })
  await $.tool.call({ tool: 'Bash', command: 'rtk proxy herdr agent prompt w4:p4 "note test/cloud-fr-777-x"' })
  await $.tool.call({ tool: 'Bash', command: 'rtk proxy ~/.optmem/memo note "CLOUD-FR-810 parked"' })

  const ui = await $.ui.mount(STATUS)
  expect((await ui.find({ type: 'Text', text: /FR/ }))?.text).toBe('CLOUD-FR-807')
  await ui.unmount()
})

test('a subagent reading other FRs does not change the work', async ($, on) => {
  on('tool.call', () => ({ result: {} }))
  await $.tool.call({ tool: 'Bash', command: 'git switch -c test/cloud-fr-807-dominant-trend' })
  await $.tool.call({ tool: 'Bash', command: 'rg CLOUD-FR-713 src', agentId: 'a1' })

  const ui = await $.ui.mount(STATUS)
  expect((await ui.find({ type: 'Text', text: /FR/ }))?.text).toBe('CLOUD-FR-807')
  await ui.unmount()
})

test("after five idle minutes Clawd stands still and waits for work", async ($, on) => {
  // Six minutes on the clock, idle since the start.
  on("state.get", async (_, e, next) => {
    if (e.plugin === "work-focus" && e.key === "clock") return { value: { value: 6 * 60 * 1000, version: 1 } }
    if (e.plugin === "work-focus" && e.key === "idleSince") return { value: { value: 0, version: 1 } }
    return next(e)
  })

  const ui = await $.ui.mount(STATUS)
  expect(await ui.find({ type: "Text", text: /waiting for work/ })).toBeDefined()
  expect(await ui.find({ type: "Text", text: /bored/ })).toBeUndefined()
  await ui.unmount()

  const busy = await $.ui.mount({ ...STATUS, props: { ...STATUS.props, isWorking: true } })
  expect(await busy.find({ type: "Text", text: /waiting for work/ })).toBeUndefined()
  await busy.unmount()
})

test('a prompt naming a Marvel hero draws him in place of Clawd; naming Clawd brings him back', async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const desktop = { ...STATUS, surface: 'desktop' } as const
  const before = await $.ui.mount(desktop)
  const clawd = ((await before.find({ type: 'Image', key: 'clawd' }))?.props.source as { png: string }).png
  await before.unmount()

  for (const [prompt, alt] of [['show thor please', 'thor'], ['now Iron Man and the Hulk', 'hulk'], ['captain america', 'cap']]) {
    await $.prompt.submit({ text: prompt } as never)
    const ui = await $.ui.mount(desktop)
    expect((await ui.find({ type: 'Image', key: 'clawd' }))?.props.alt).toBe(alt)
    await ui.unmount()
  }

  await $.prompt.submit({ text: 'back to clawd' } as never)
  const after = await $.ui.mount(desktop)
  expect(((await after.find({ type: 'Image', key: 'clawd' }))?.props.source as { png: string }).png).toBe(clawd)
  await after.unmount()
})
