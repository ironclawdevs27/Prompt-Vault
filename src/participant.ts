import * as vscode from 'vscode';
import { PromptStorage } from './storage';

const PARTICIPANT_ID = 'promptvault.copilot';

export function registerChatParticipant(context: vscode.ExtensionContext, storage: PromptStorage) {
    const participant = vscode.chat.createChatParticipant(PARTICIPANT_ID, makeHandler(storage));
    participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'icons', 'icon48.png');
    context.subscriptions.push(participant);
}

function makeHandler(storage: PromptStorage): vscode.ChatRequestHandler {
    return async (
        request: vscode.ChatRequest,
        chatContext: vscode.ChatContext,
        response: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ) => {
        switch (request.command) {
            case 'help':   return handleHelp(response, storage);
            case 'status': return handleStatus(response, storage);
            case 'export': return handleExport(response, storage);
            case 'clear':  return handleClear(response, storage);
        }
        await handleChat(request, chatContext, response, token, storage);
    };
}

async function handleChat(
    request: vscode.ChatRequest,
    chatContext: vscode.ChatContext,
    response: vscode.ChatResponseStream,
    token: vscode.CancellationToken,
    storage: PromptStorage
) {
    const userPrompt = request.prompt.trim();
    if (!userPrompt) {
        response.markdown('Please enter a message. Example: `@promptvault how do I reverse a string in Python?`');
        return;
    }

    const model = await selectModel();
    if (!model) {
        response.markdown(
            '**PromptVault:** No GitHub Copilot language model is available.\n\n' +
            'Make sure GitHub Copilot is installed, signed in, and that you have an active subscription.'
        );
        return;
    }

    const messages = buildMessageHistory(chatContext, userPrompt);

    let fullResponse = '';
    try {
        const chatResponse = await model.sendRequest(messages, {}, token);
        for await (const fragment of chatResponse.text) {
            response.markdown(fragment);
            fullResponse += fragment;
        }
    } catch (err) {
        if (err instanceof vscode.LanguageModelError) {
            response.markdown(`**PromptVault Error:** ${err.message} (code: \`${err.code}\`)`);
            return;
        }
        throw err;
    }

    if (!fullResponse.trim()) {
        return; // Empty response — nothing useful to save
    }

    const config = vscode.workspace.getConfiguration('promptvault');
    if (config.get<boolean>('autoSave', true)) {
        await storage.saveEntry({
            prompt: userPrompt,
            response: fullResponse,
            model: `${model.vendor}/${model.family}`,
            timestamp: new Date()
        });
        const stats = storage.getTodayStats();
        // Use a button instead of a command: URI (chat panels block command: links for security)
        response.button({
            command: 'promptvault.openLog',
            title: `PromptVault: logged #${stats.count} — open log`
        });
    }
}

async function selectModel(): Promise<vscode.LanguageModelChat | undefined> {
    const config = vscode.workspace.getConfiguration('promptvault');
    const preferred = config.get<string>('preferredModel', '');

    const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });
    if (models.length === 0) {
        return undefined;
    }

    if (preferred) {
        const match = models.find(m => m.family === preferred || m.id === preferred);
        if (match) {
            return match;
        }
    }

    // Prefer more capable models
    const priority = ['gpt-4.1', 'claude-sonnet-4-5', 'o3', 'gpt-4o', 'gpt-4', 'claude-sonnet', 'gpt-4-turbo'];
    for (const family of priority) {
        const match = models.find(m => m.family.toLowerCase().includes(family.toLowerCase()));
        if (match) {
            return match;
        }
    }

    return models[0];
}

/**
 * Builds the message array for the LM request.
 *
 * Only turns that belong to this participant are included — history also
 * contains turns from @workspace, @github, and other participants which must
 * be excluded to avoid injecting irrelevant context.
 *
 * The system instruction is merged into the first user turn so we never
 * produce two consecutive User messages, which confuses some models.
 */
function buildMessageHistory(
    chatContext: vscode.ChatContext,
    currentPrompt: string
): vscode.LanguageModelChatMessage[] {
    const SYSTEM_INSTRUCTION =
        'You are a helpful GitHub Copilot assistant. Answer questions clearly and concisely.';

    const messages: vscode.LanguageModelChatMessage[] = [];

    // Filter to only turns from this participant — chatContext.history contains
    // turns from ALL participants in the session (@workspace, @github, etc.)
    const ownHistory = chatContext.history.filter(
        turn => turn.participant === PARTICIPANT_ID
    );

    let systemInjected = false;

    for (const turn of ownHistory) {
        if (turn instanceof vscode.ChatRequestTurn) {
            const content = systemInjected
                ? turn.prompt
                : `${SYSTEM_INSTRUCTION}\n\n${turn.prompt}`;
            messages.push(vscode.LanguageModelChatMessage.User(content));
            systemInjected = true;
        } else if (turn instanceof vscode.ChatResponseTurn) {
            const text = turn.response
                .filter((p): p is vscode.ChatResponseMarkdownPart =>
                    p instanceof vscode.ChatResponseMarkdownPart
                )
                .map(p => p.value.value)
                .join('');
            if (text) {
                messages.push(vscode.LanguageModelChatMessage.Assistant(text));
            }
        }
    }

    // If no own history was found, system instruction goes with the current prompt
    const finalPrompt = systemInjected
        ? currentPrompt
        : `${SYSTEM_INSTRUCTION}\n\n${currentPrompt}`;
    messages.push(vscode.LanguageModelChatMessage.User(finalPrompt));

    return messages;
}

// ── Slash command handlers ──────────────────────────────────────────────────

function handleHelp(response: vscode.ChatResponseStream, storage: PromptStorage) {
    const stats = storage.getTodayStats();
    const savePath = storage.getSavePath();
    response.markdown(
        `## PromptVault — GitHub Copilot Logger\n\n` +
        `Type any message after \`@promptvault\` to chat with GitHub Copilot. ` +
        `Every prompt and response is automatically saved to a daily \`.txt\` log file.\n\n` +
        `### Slash Commands\n` +
        `| Command | Description |\n` +
        `|---------|-------------|\n` +
        `| \`@promptvault /help\` | Show this help |\n` +
        `| \`@promptvault /status\` | Show today's log stats |\n` +
        `| \`@promptvault /export\` | Open today's log in the editor |\n` +
        `| \`@promptvault /clear\` | Clear all saved logs |\n\n` +
        `### Command Palette  (\`Ctrl+Shift+P\`)\n` +
        `Search **PromptVault** for export, view, and settings commands.\n\n` +
        `### Today's Stats\n` +
        `- Prompts logged today: **${stats.count}**\n` +
        `- Log directory: \`${savePath}\`\n\n` +
        `### Settings\n` +
        `| Key | Default | Description |\n` +
        `|-----|---------|-------------|\n` +
        `| \`promptvault.savePath\` | \`~/.promptvault\` | Folder for log files |\n` +
        `| \`promptvault.autoSave\` | \`true\` | Auto-save every exchange |\n` +
        `| \`promptvault.preferredModel\` | _(auto)_ | Copilot model family to use |`
    );
}

function handleStatus(response: vscode.ChatResponseStream, storage: PromptStorage) {
    const stats = storage.getTodayStats();
    const allDays = Object.keys(storage.getAllEntries());
    const autoSave = vscode.workspace.getConfiguration('promptvault').get<boolean>('autoSave', true);
    response.markdown(
        `## PromptVault Status\n\n` +
        `- **Today's prompts:** ${stats.count}\n` +
        `- **Total days logged:** ${allDays.length}\n` +
        `- **Log directory:** \`${storage.getSavePath()}\`\n` +
        `- **Auto-save:** ${autoSave ? 'ON' : 'OFF'}`
    );
}

async function handleExport(response: vscode.ChatResponseStream, storage: PromptStorage) {
    const stats = storage.getTodayStats();
    if (stats.count === 0) {
        response.markdown("No prompts logged today yet. Just chat: `@promptvault your question here`.");
        return;
    }
    response.markdown(`Opening today's log (${stats.count} entries)…`);
    await vscode.commands.executeCommand('promptvault.openLog');
}

async function handleClear(response: vscode.ChatResponseStream, storage: PromptStorage) {
    const confirm = await vscode.window.showWarningMessage(
        'PromptVault: Clear ALL saved prompt logs? This cannot be undone.',
        { modal: true },
        'Clear All'
    );
    if (confirm === 'Clear All') {
        storage.clearAll();
        response.markdown('All PromptVault logs have been cleared.');
    } else {
        response.markdown('Clear cancelled.');
    }
}
