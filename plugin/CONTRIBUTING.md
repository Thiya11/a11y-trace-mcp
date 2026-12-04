## Releasing

When publishing a new npm version, also update the plugin in the same PR:

1. `plugin/.claude-plugin/plugin.json` → `"version"`
2. `plugin/.claude-plugin/plugin.json` → `mcpServers.a11y-trace.args` → `a11y-trace-mcp@<new version>`
3. Run `claude plugin validate ./` and resubmit the update in the developer portal.
