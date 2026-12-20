import * as vscode from 'vscode';
import * as os from 'os';
import {
  EXPORT_ERROR_INVALID_DATA,
  OPEN_FILE,
  OPEN_FOLDER,
  PNG_FILTER_LABEL,
  exportErrorRetry,
  exportSuccess,
} from './i18n';

function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

/** Webview Canvas 产出的 data URL → 保存对话框 → workspace.fs.writeFile */
export async function savePng(dataUrl: string): Promise<void> {
  const fileName = `typing-tps-${timestamp()}.png`;
  const root = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(os.homedir());
  const defaultUri = vscode.Uri.joinPath(root, fileName);

  const uri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: { [PNG_FILTER_LABEL]: ['png'] },
  });
  if (!uri) return;

  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !dataUrl.startsWith('data:image/png')) {
    void vscode.window.showErrorMessage(EXPORT_ERROR_INVALID_DATA);
    return;
  }

  const bytes = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  try {
    await vscode.workspace.fs.writeFile(uri, bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    void vscode.window.showErrorMessage(exportErrorRetry(msg));
    return;
  }

  const pick = await vscode.window.showInformationMessage(
    exportSuccess(fileName),
    OPEN_FILE,
    OPEN_FOLDER,
  );
  if (pick === OPEN_FILE) {
    await vscode.env.openExternal(uri);
  } else if (pick === OPEN_FOLDER) {
    await vscode.commands.executeCommand('revealFileInOS', uri);
  }
}
