import * as http from 'http';

/** Payload sent by the Competitive Companion browser extension. */
export interface CompanionProblem {
  name: string;
  group?: string;
  url?: string;
  interactive?: boolean;
  memoryLimit?: number;
  timeLimit?: number;
  tests: { input: string; output: string }[];
  batch?: { id: string; size: number };
}

const LOOPBACK = /^(::1|127\.|::ffff:127\.)/;
/** Host header of a request made to this machine (not to a domain that points here). */
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/i;
/** Browser extensions; web pages (http/https origins) may not use the /cpforge/ routes. */
const EXTENSION_ORIGIN = /^(chrome|moz|safari-web)-extension:\/\//;

/** Handles /cpforge/... requests from the CP Forge browser extension (submitting, importing). */
export type RouteReply = { status: number; body?: unknown };
export type Route = (method: string, path: string, body: unknown) => RouteReply | Promise<RouteReply>;

export class CompanionServer {
  private server?: http.Server;
  port = 0;
  listening = false;
  error?: string;

  constructor(
    private readonly onProblem: (p: CompanionProblem) => void,
    private readonly onStatus: () => void,
    private readonly route?: Route,
  ) {}

  private extra?: http.Server;

  /**
   * Listens on the loopback addresses only (127.0.0.1, and ::1 when the machine has IPv6), so the
   * port is never reachable from the network and no firewall prompt appears.
   */
  start(port: number): void {
    this.stop();
    this.port = port;
    this.error = undefined;
    const handler = (req: http.IncomingMessage, res: http.ServerResponse) => this.handle(req, res);
    const srv = http.createServer(handler);
    srv.on('error', (e: NodeJS.ErrnoException) => {
      this.listening = false;
      this.error = e.code === 'EADDRINUSE' ? `Port ${port} is busy (cph or another tool is using it)` : `Listener error: ${e.message}`;
      this.onStatus();
    });
    srv.listen({ port, host: '127.0.0.1' }, () => {
      this.listening = true;
      this.onStatus();
    });
    this.server = srv;
    // "localhost" may resolve to ::1 first; listen there too when possible (failures are fine).
    const v6 = http.createServer(handler);
    v6.on('error', () => v6.close());
    v6.listen({ port, host: '::1', ipv6Only: true });
    this.extra = v6;
  }

  stop(): void {
    this.server?.close();
    this.extra?.close();
    this.server = undefined;
    this.extra = undefined;
    this.listening = false;
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    // Only the browser on this machine, never the local network.
    if (!LOOPBACK.test(req.socket.remoteAddress ?? '')) {
      res.writeHead(403).end();
      return;
    }
    // DNS rebinding: a web page whose domain now points at 127.0.0.1 still sends its own Host.
    if (!LOCAL_HOST.test(String(req.headers.host ?? ''))) {
      res.writeHead(403).end();
      return;
    }
    const path = (req.url ?? '/').split('?')[0];
    if (path.startsWith('/cpforge/')) {
      this.handleRoute(req, res, path);
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('CP Forge is listening.');
      return;
    }
    // Problems come from the Competitive Companion extension (or a local tool without an Origin).
    // A web page could POST here too; its http(s) Origin is refused.
    const origin = req.headers.origin;
    if (origin && !EXTENSION_ORIGIN.test(origin)) {
      res.writeHead(403).end();
      return;
    }
    readBody(req, (text) => {
      res.writeHead(200).end();
      try {
        const p = cleanProblem(JSON.parse(text));
        if (p) this.onProblem(p);
      } catch {
        /* not a problem payload */
      }
    });
  }

  private handleRoute(req: http.IncomingMessage, res: http.ServerResponse, path: string): void {
    // A web page could reach localhost too; its Origin is http(s)://…, which is refused here.
    const origin = req.headers.origin;
    if (origin && !EXTENSION_ORIGIN.test(origin)) {
      res.writeHead(403).end();
      return;
    }
    const cors: Record<string, string> = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' }).end();
      return;
    }
    const reply = (body: unknown) => {
      const route = this.route;
      Promise.resolve()
        .then(() => (route ? route(req.method ?? 'GET', path, body) : { status: 404 }))
        .catch((): RouteReply => ({ status: 500 }))
        .then((r) => res.writeHead(r.status, { 'Content-Type': 'application/json', ...cors }).end(JSON.stringify(r.body ?? {})));
    };
    if (req.method !== 'POST') {
      reply(undefined);
      return;
    }
    readBody(req, (text) => {
      try {
        reply(JSON.parse(text));
      } catch {
        res.writeHead(400, cors).end();
      }
    });
  }
}

/**
 * Keeps only well-formed fields of a Competitive Companion payload: strings stay strings, limits
 * become positive numbers, anything else is dropped. Returns undefined when it is not a problem.
 */
export function cleanProblem(raw: unknown): CompanionProblem | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  const num = (v: unknown, max: number) => {
    const n = typeof v === 'string' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), max) : undefined;
  };
  const name = str(p.name, 300)?.trim();
  if (!name || !Array.isArray(p.tests)) return undefined;
  const tests = p.tests
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
    .map((t) => ({ input: str(t.input, Infinity) ?? '', output: str(t.output, Infinity) ?? '' }));
  const b = p.batch as Record<string, unknown> | undefined;
  const batchId = b && typeof b === 'object' ? str(b.id, 200) : undefined;
  const batchSize = b && typeof b === 'object' ? num(b.size, 1000) : undefined;
  return {
    name,
    group: str(p.group, 300),
    url: str(p.url, 2000),
    interactive: p.interactive === true,
    timeLimit: num(p.timeLimit, 600000),
    memoryLimit: num(p.memoryLimit, 1 << 20),
    tests,
    ...(batchId && batchSize ? { batch: { id: batchId, size: batchSize } } : {}),
  };
}

function readBody(req: http.IncomingMessage, done: (text: string) => void): void {
  const chunks: Buffer[] = [];
  let size = 0;
  req.on('data', (c: Buffer) => {
    size += c.length;
    if (size > 64 * 1024 * 1024) req.destroy();
    else chunks.push(c);
  });
  req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
}
