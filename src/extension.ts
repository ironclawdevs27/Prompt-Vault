import * as vscode from 'vscode';
import { registerChatParticipant } from './participant';
import { registerCommands } from './commands';
import { PromptStorage } from './storage';

export function activate(context: vscode.ExtensionContext) {
    const storage = new PromptStorage();
    registerChatParticipant(context, storage);
    registerCommands(context, storage);

    console.log('[PromptVault] Extension activated. Use @promptvault in Copilot Chat to log conversations.');
}

export function deactivate() {}
