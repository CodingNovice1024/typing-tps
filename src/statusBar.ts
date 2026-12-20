import * as vscode from 'vscode';
import type { LiveSnapshot } from './types';
import { STATUS_ITEM_NAME, statusBarText, statusBarTooltip } from './i18n';
import { CMD } from './protocol';

export class StatusBar {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.name = STATUS_ITEM_NAME;
    this.item.command = CMD.OPEN_PANEL;
    this.item.show();
  }

  update(s: LiveSnapshot): void {
    this.item.text = statusBarText(s);
    this.item.tooltip = statusBarTooltip(s);
  }

  dispose(): void {
    this.item.dispose();
  }
}
