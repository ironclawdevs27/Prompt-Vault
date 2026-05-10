# Changelog

All notable changes to PromptVault will be documented here.

## [1.0.0] — 2026-05-08

### Added
- `@promptvault` chat participant in VS Code Copilot Chat panel
- Automatic logging of every prompt and response to daily `.txt` files
- Multi-turn conversation context preserved correctly across exchanges
- Slash commands: `/help`, `/status`, `/export`, `/clear`
- Command Palette commands: Open Log, Export Today, Export All, Clear All, Set Save Path, Show Status
- Configurable save path — supports local folders, OneDrive, SharePoint, network shares
- Auto-model selection: prefers most capable available Copilot model; falls back gracefully
- Configurable preferred model via `promptvault.preferredModel` setting
- Toggle logging on/off without uninstalling via `promptvault.autoSave` setting
- Error notifications for file-system failures (disk full, permission denied, bad path)
- Warning when configured save path is invalid, with automatic fallback to `~/.promptvault`
- "Open log" button rendered after each logged response
- Export Today command with save-to-location dialog
- Export All command combining all days into one file, with save-to-location dialog
