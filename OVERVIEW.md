# Better Sidebar

Choose Better Sidebar in Paseo's sidebar settings to group workspaces by host and project. Pinned workspaces appear first. The default sort uses the latest user prompt or assistant reply, whichever came later. The timestamp updates during the first turn. You can also sort by last prompt or creation time.

The sidebar supports selecting multiple workspaces to pin, unpin, or archive. You can switch back to Paseo's default view in settings.

Better Sidebar follows Paseo's language setting. It shows Simplified Chinese when Paseo resolves to Chinese and English for other languages.

For historical reply times, the plugin reads local Codex, DeepSeek Harness, and OpenCode session records. For other hosts it uses the timeline available through Paseo. The plugin does not send conversation data to an external service.

On the Windows desktop app, a confirmed move between ordinary directory projects restarts Paseo, backs up the workspace index, and updates the workspace's project assignment. The files stay in their original directory. This operation is limited to workspaces local to the desktop host.
