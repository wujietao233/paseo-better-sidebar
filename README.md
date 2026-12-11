# Better Sidebar

[简体中文](README.zh-CN.md)

Better Sidebar adds a workspace view for Paseo 0.20.2 or later. After installation, choose **Better Sidebar** under **Settings → Sidebar → Sidebar view**.

## Features

- Browse workspaces by host and project. Pinned workspaces appear first. Within each project, the default order uses the latest prompt or assistant reply, whichever came later. The timestamp updates during the first turn. The display menu also offers sorting by last prompt or creation time.
- Select multiple workspaces to pin, unpin, or archive them together.
- On Paseo for Windows, move a local directory workspace between projects. The move preserves the working directory and saves an index backup under `.migration` in the plugin directory. Confirming the move restarts Paseo.
- Use the sidebar in English or Simplified Chinese. Better Sidebar follows Paseo's language setting and falls back to English for other languages. Select **System** in Paseo to follow your device language.

The plugin reads local Codex, DeepSeek Harness, and OpenCode session files to recover historical reply times. On other hosts, historical time accuracy depends on the timeline data supplied by Paseo.

Switch back to Paseo's default view for its read and unread controls, archive undo, workspace row shortcuts, and inline pull request information.

## Installation

```bash
paseo plugin install git:wujietao233/paseo-better-sidebar --ref v0.1.1
```

The Paseo daemon needs npm on its command path. Git installations use the committed lockfile to install build dependencies with dependency lifecycle scripts disabled.

## Development

Run `npm ci --ignore-scripts` to install the locked dependencies, then run `npm run typecheck` and `npm test`. The tests use Node.js native TypeScript type stripping and require Node.js 22.18+ or Node.js 24.

To load a local checkout, run `paseo plugin install "<absolute-path-to-checkout>"`.

## Credits

Some sidebar interactions come from Cocean001's Conversation Folders, whose package metadata lists the MIT license. [Upstream repository](https://github.com/Cocean001/paseo-conversation-folders) · [Third-party notices](THIRD-PARTY-NOTICES.txt)
