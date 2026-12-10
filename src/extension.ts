import * as vscode from 'vscode';
import { Controller } from './controller';

export function activate(context: vscode.ExtensionContext) {
  const controller = new Controller(context);
  context.subscriptions.push(controller);
  // Hooks used by the integration tests: read the panel state, send a panel message.
  return { viewState: () => controller.snapshot(), send: (m: unknown) => controller.handleMessage(m) };
}

export function deactivate(): void {
  /* Controller is disposed through context.subscriptions */
}
