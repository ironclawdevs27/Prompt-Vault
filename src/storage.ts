import * as vscode from 'vscode';
import * as fsp from 'fs/promises';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface PromptEntry {
    prompt: string;
    response: string;
    model: string;
    timestamp: Date;
}

export class PromptStorage {
    constructor() {}

    getSavePath(): string {
        const config = vscode.workspace.getConfiguration('promptvault');
        const customPath = config.get<string>('savePath', '');

        if (customPath) {
            if (fs.existsSync(customPath)) {
                return customPath;
            }
            // Path configured but missing — try to create it before falling back
            try {
                fs.mkdirSync(customPath, { recursive: true });
                return customPath;
            } catch {
                vscode.window.showWarningMessage(
                    `PromptVault: Configured save path "${customPath}" could not be created. ` +
                    `Falling back to ~/.promptvault. Run "PromptVault: Set Save Path" to fix this.`
                );
            }
        }

        const defaultPath = path.join(os.homedir(), '.promptvault');
        if (!fs.existsSync(defaultPath)) {
            fs.mkdirSync(defaultPath, { recursive: true });
        }
        return defaultPath;
    }

    getLogFilePath(date?: string): string {
        const dateStr = date ?? new Date().toISOString().split('T')[0];
        return path.join(this.getSavePath(), `prompts_${dateStr}.txt`);
    }

    async saveEntry(entry: PromptEntry): Promise<void> {
        if (!entry.response.trim()) {
            return; // Do not persist entries with an empty response
        }

        const dateStr = entry.timestamp.toISOString().split('T')[0];
        const timeStr = entry.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const filePath = this.getLogFilePath(dateStr);

        try {
            let entryIndex = 1;
            if (!fs.existsSync(filePath)) {
                await fsp.writeFile(filePath, buildHeader(dateStr), 'utf8');
            } else {
                const existing = await fsp.readFile(filePath, 'utf8');
                const matches = existing.match(/^\[\d+\]/gm);
                entryIndex = (matches?.length ?? 0) + 1;
            }
            await fsp.appendFile(filePath, formatEntry(entry, entryIndex, timeStr), 'utf8');
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`PromptVault: Failed to write log — ${msg}`);
        }
    }

    getAllEntries(): Record<string, string> {
        const result: Record<string, string> = {};
        try {
            const savePath = this.getSavePath();
            const files = fs.readdirSync(savePath).filter(f => /^prompts_\d{4}-\d{2}-\d{2}\.txt$/.test(f));
            for (const file of files) {
                const date = file.replace('prompts_', '').replace('.txt', '');
                result[date] = fs.readFileSync(path.join(savePath, file), 'utf8');
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`PromptVault: Failed to read logs — ${msg}`);
        }
        return result;
    }

    clearAll(): void {
        try {
            const savePath = this.getSavePath();
            const files = fs.readdirSync(savePath).filter(f => /^prompts_\d{4}-\d{2}-\d{2}\.txt$/.test(f));
            for (const file of files) {
                fs.unlinkSync(path.join(savePath, file));
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`PromptVault: Failed to clear logs — ${msg}`);
        }
    }

    getTodayStats(): { count: number; path: string } {
        const filePath = this.getLogFilePath();
        if (!fs.existsSync(filePath)) {
            return { count: 0, path: filePath };
        }
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            const matches = content.match(/^\[\d+\]/gm);
            return { count: matches?.length ?? 0, path: filePath };
        } catch {
            return { count: 0, path: filePath };
        }
    }
}

// Header box: top/bottom bar is 56 chars (1 + 54 + 1), content row padded to 54 inner chars
function buildHeader(date: string): string {
    const inner = ' PROMPTVAULT — GitHub Copilot Log ';
    const padded = inner.padEnd(54);
    return (
        `╔${'═'.repeat(54)}╗\n` +
        `║${padded}║\n` +
        `╚${'═'.repeat(54)}╝\n\n` +
        `📅  ${date}\n` +
        `${'━'.repeat(56)}\n\n`
    );
}

function formatEntry(entry: PromptEntry, index: number, time: string): string {
    const num = String(index).padStart(3, '0');
    return (
        `[${num}] ${time}  🤖 ${entry.model}\n\n` +
        `PROMPT:\n${entry.prompt}\n\n` +
        `RESPONSE:\n${entry.response}\n\n` +
        `${'─'.repeat(56)}\n\n`
    );
}
