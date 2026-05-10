import * as vscode from 'vscode';
import * as fsp from 'fs/promises';
import * as fs from 'fs';
import * as path from 'path';
import { PromptStorage } from './storage';

export function registerCommands(context: vscode.ExtensionContext, storage: PromptStorage) {
    context.subscriptions.push(
        // Open today's file in the VS Code editor (read / browse)
        vscode.commands.registerCommand('promptvault.openLog', async () => {
            const stats = storage.getTodayStats();
            if (!fs.existsSync(stats.path)) {
                vscode.window.showInformationMessage(
                    'No log for today yet. Use @promptvault in Copilot Chat to start logging.'
                );
                return;
            }
            await vscode.window.showTextDocument(vscode.Uri.file(stats.path));
        }),

        // Export today's log: let the user pick where to save the copy
        vscode.commands.registerCommand('promptvault.exportToday', async () => {
            const stats = storage.getTodayStats();
            if (!fs.existsSync(stats.path)) {
                vscode.window.showInformationMessage(
                    'No prompts logged today. Use @promptvault in Copilot Chat to start logging.'
                );
                return;
            }
            const today = new Date().toISOString().split('T')[0];
            const dest = await vscode.window.showSaveDialog({
                defaultUri: vscode.Uri.file(path.join(storage.getSavePath(), `prompts_${today}.txt`)),
                filters: { 'Text files': ['txt'], 'All files': ['*'] },
                title: 'Export today\'s prompts'
            });
            if (!dest) {
                return;
            }
            try {
                await fsp.copyFile(stats.path, dest.fsPath);
                const open = await vscode.window.showInformationMessage(
                    `PromptVault: Exported ${stats.count} prompt(s) to ${dest.fsPath}`,
                    'Open File'
                );
                if (open === 'Open File') {
                    await vscode.window.showTextDocument(dest);
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                vscode.window.showErrorMessage(`PromptVault: Export failed — ${msg}`);
            }
        }),

        // Export all days: let the user pick where to save the combined file
        vscode.commands.registerCommand('promptvault.exportAll', async () => {
            const entries = storage.getAllEntries();
            const dates = Object.keys(entries).sort();
            if (dates.length === 0) {
                vscode.window.showInformationMessage(
                    'No prompts logged yet. Use @promptvault in Copilot Chat to start logging.'
                );
                return;
            }

            const dest = await vscode.window.showSaveDialog({
                defaultUri: vscode.Uri.file(
                    path.join(storage.getSavePath(), `promptvault_all_${new Date().toISOString().split('T')[0]}.txt`)
                ),
                filters: { 'Text files': ['txt'], 'All files': ['*'] },
                title: 'Export all prompt logs'
            });
            if (!dest) {
                return;
            }

            let combined =
                `╔${'═'.repeat(54)}╗\n` +
                `║${' PROMPTVAULT — GitHub Copilot Log '.padEnd(54)}║\n` +
                `╚${'═'.repeat(54)}╝\n\n` +
                `Exported: ${new Date().toLocaleString()}\n` +
                `Total days: ${dates.length}\n\n`;

            for (const date of dates) {
                // Each daily file starts with its own ╔══╗ box header — strip it
                // so the combined file has only one header at the top.
                // Keep everything from the 📅 date line onward.
                const raw = entries[date];
                const dateLineIdx = raw.indexOf('📅');
                const chunk = dateLineIdx >= 0 ? raw.slice(dateLineIdx) : raw;
                combined += chunk + '\n\n';
            }

            try {
                await fsp.writeFile(dest.fsPath, combined, 'utf8');
                const open = await vscode.window.showInformationMessage(
                    `PromptVault: Exported ${dates.length} day(s) to ${dest.fsPath}`,
                    'Open File'
                );
                if (open === 'Open File') {
                    await vscode.window.showTextDocument(dest);
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                vscode.window.showErrorMessage(`PromptVault: Export failed — ${msg}`);
            }
        }),

        vscode.commands.registerCommand('promptvault.clearAll', async () => {
            const all = storage.getAllEntries();
            const count = Object.keys(all).length;
            if (count === 0) {
                vscode.window.showInformationMessage('PromptVault: No saved logs to clear.');
                return;
            }
            const confirm = await vscode.window.showWarningMessage(
                `PromptVault: Delete all logs across ${count} day(s)? This cannot be undone.`,
                { modal: true },
                'Delete All'
            );
            if (confirm === 'Delete All') {
                storage.clearAll();
                vscode.window.showInformationMessage('PromptVault: All logs cleared.');
            }
        }),

        vscode.commands.registerCommand('promptvault.setSavePath', async () => {
            const result = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                title: 'PromptVault: Select folder for log files'
            });
            if (result?.[0]) {
                const config = vscode.workspace.getConfiguration('promptvault');
                await config.update('savePath', result[0].fsPath, vscode.ConfigurationTarget.Global);
                vscode.window.showInformationMessage(
                    `PromptVault: Logs will be saved to ${result[0].fsPath}`
                );
            }
        }),

        vscode.commands.registerCommand('promptvault.showStatus', () => {
            const stats = storage.getTodayStats();
            const allDays = Object.keys(storage.getAllEntries()).length;
            vscode.window.showInformationMessage(
                `PromptVault: ${stats.count} prompt(s) today · ${allDays} total day(s) · Log: ${stats.path}`
            );
        })
    );
}
