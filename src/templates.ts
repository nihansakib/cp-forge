import * as fs from 'fs';
import { expandHome } from './config';

export interface TemplateInfo {
  problemName: string;
  url?: string;
  group?: string;
}

/**
 * Contents of a new solution file: empty, unless the user set a template file for the language
 * (cpforge.templates). Comment lines whose placeholder is empty are dropped.
 */
export function renderTemplate(langId: string, info: TemplateInfo, userTemplates: Record<string, string>): string {
  let tpl = '';
  const custom = userTemplates[langId];
  if (custom) {
    try {
      tpl = fs.readFileSync(expandHome(custom), 'utf8');
    } catch {
      /* unreadable template: start empty */
    }
  }
  const now = new Date();
  const values: Record<string, string> = {
    problemName: info.problemName,
    url: info.url ?? '',
    group: info.group ?? '',
    date: now.toISOString().slice(0, 10),
    time: now.toTimeString().slice(0, 5),
  };
  const out: string[] = [];
  for (const line of tpl.split('\n')) {
    let empty = false;
    const filled = line.replace(/\$\{(\w+)\}/g, (m, k: string) => {
      if (!(k in values)) return m;
      if (!values[k]) empty = true;
      return values[k];
    });
    if (empty && /^\s*(\/\/|#|\*|\/\*)/.test(line)) continue;
    out.push(filled);
  }
  return out.join('\n');
}
