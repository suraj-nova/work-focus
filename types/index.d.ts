export type Hero = 'ironman' | 'cap' | 'thor' | 'hulk'
export type Focus = { fr: string | null; ticket: string | null; task?: string | null; cleared?: boolean }

declare module 'claude-code' {
  interface PluginState {
    'work-focus': { focus: Focus; agents: number; clock: number; idleSince: number | null; hero: Hero | null }
  }
}
