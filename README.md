# work-focus

A Claude Code mod that shows, under the prompt, the requirement (FR) and ticket the session is working on, with Clawd
beside it: at the laptop while Claude works, playing football while idle.

- The desktop app, and terminals that draw pictures (Ghostty, kitty), show the real GIF frames.
- Every other terminal, VS Code and the mobile apps show Clawd in braille dots, two rows tall.
- Name a Marvel hero in a prompt (Iron Man, Captain America, Thor, Hulk) and he replaces Clawd: repulsor beam,
  shield throw, lightning, wall smash. Name Clawd to bring him back.
- `/focus-clear` clears the line until new work is named.

## Install

At the prompt of a terminal session:

```
/plugin install work-focus --marketplace suraj-nova/work-focus
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install work-focus --marketplace suraj-nova/work-focus
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `suraj-nova/work-focus`, then
Add plugin.

This repository is private: it installs only for people who can read it on GitHub and whose machine already has a git
credential for github.com (an SSH key, or `gh auth login` then `gh auth setup-git`).

## Pictures inside herdr

Claude Code turns pictures off inside herdr, even in Ghostty. To see the GIFs there, start Claude Code with
`CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1`, for example in `~/.zshrc`:

```
[[ "$HERDR_ENV" == 1 ]] && export CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1
```

## Credits

The Clawd GIFs are from https://cleverhack.com/clawd-claude-code-gif by Joy Larkin.
