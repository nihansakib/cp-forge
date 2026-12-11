import * as crypto from 'crypto';
import * as http from 'http';
import type { Duplex } from 'stream';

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
/** RFC 6455: the server proves it speaks WebSocket by hashing the client's key with this. */
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
/** Messages from the browser are tiny (hello, keep-alive); anything larger is refused. */
const WS_MAX = 64 * 1024;

/** Handles /cpforge/... requests from the CP Forge browser extension (submitting, importing). */
export type RouteReply = { status: number; body?: unknown };
export type Route = (method: string, path: string, body: unknown) => RouteReply | Promise<RouteReply>;

export class CompanionServer {
  private server?: http.Server;
  port = 0;
  listening = false;
  error?: string;
  /** The port belongs to CP Forge in another VS Code window (this one takes over when that closes). */
  otherWindow = false;
  private retry?: NodeJS.Timeout;

  constructor(
    private readonly onProblem: (p: CompanionProblem) => void,
    private readonly onStatus: () => void,
    private readonly route?: Route,
  ) {}

  private extra?: http.Server;
  /** CP Forge Submit keeps a WebSocket open while the browser runs, so VS Code can ask it for pages (with its version). */
  private readonly peers = new Map<Duplex, string>();

  /** How many browsers (CP Forge Submit) are connected right now. */
  get browsers(): number {
    return this.peers.size;
  }

  /** The versions of CP Forge Submit connected right now ('' until one says hello). */
  get browserVersions(): string[] {
    return [...this.peers.values()];
  }

  /** Sends a message to every connected CP Forge Submit; returns how many got it. */
  tell(msg: unknown): number {
    const frame = wsFrame(0x1, Buffer.from(JSON.stringify(msg)));
    for (const s of this.peers.keys()) s.write(frame);
    return this.peers.size;
  }

  /**
   * Listens on the loopback addresses only (127.0.0.1, and ::1 when the machine has IPv6), so the
   * port is never reachable from the network and no firewall prompt appears.
   */
  start(port: number): void {
    this.stop();
    this.port = port;
    // The last error stays until this attempt ends, so a window waiting for the port stays quiet.
    const handler = (req: http.IncomingMessage, res: http.ServerResponse) => this.handle(req, res);
    const upgrade = (req: http.IncomingMessage, socket: Duplex, head: Buffer) => this.upgrade(req, socket, head);
    const srv = http.createServer(handler);
    srv.on('upgrade', upgrade);
    srv.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code !== 'EADDRINUSE') {
        this.setState(false, `Listener error: ${e.message}`, false);
        return;
      }
      // Another VS Code window with CP Forge? Then wait for it to close and take the port over.
      void isCpForge(port).then((mine) => {
        if (this.server !== srv) return;
        if (!mine) {
          this.setState(false, `Port ${port} is busy (cph or another tool is using it)`, false);
          return;
        }
        this.setState(false, `Another VS Code window has port ${port}`, true);
        this.retry = setTimeout(() => {
          if (this.server === srv) this.start(port);
        }, 5000);
      });
    });
    srv.listen({ port, host: '127.0.0.1' }, () => this.setState(true, undefined, false));
    this.server = srv;
    // "localhost" may resolve to ::1 first; listen there too when possible (failures are fine).
    const v6 = http.createServer(handler);
    v6.on('upgrade', upgrade);
    v6.on('error', () => v6.close());
    v6.listen({ port, host: '::1', ipv6Only: true });
    this.extra = v6;
  }

  /** Tells the panel only about changes (a window waiting for the port tries every 5 s). */
  private setState(listening: boolean, error: string | undefined, otherWindow: boolean): void {
    const changed = listening !== this.listening || error !== this.error || otherWindow !== this.otherWindow;
    this.listening = listening;
    this.error = error;
    this.otherWindow = otherWindow;
    if (changed) this.onStatus();
  }

  stop(): void {
    clearTimeout(this.retry);
    for (const s of this.peers.keys()) s.destroy();
    this.peers.clear();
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

  /**
   * /cpforge/ws: the live link to CP Forge Submit. Same rules as the other routes (this machine,
   * a local Host, a browser extension's Origin); web pages cannot open it, since a WebSocket
   * always carries the page's own Origin.
   */
  private upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    const path = (req.url ?? '/').split('?')[0];
    const key = req.headers['sec-websocket-key'];
    if (
      path !== '/cpforge/ws' ||
      !LOOPBACK.test(req.socket.remoteAddress ?? '') ||
      !LOCAL_HOST.test(String(req.headers.host ?? '')) ||
      !EXTENSION_ORIGIN.test(String(req.headers.origin ?? '')) ||
      String(req.headers.upgrade ?? '').toLowerCase() !== 'websocket' ||
      typeof key !== 'string'
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    this.peers.set(socket, '');
    this.onStatus();
    const gone = () => {
      if (this.peers.delete(socket)) this.onStatus();
    };
    socket.on('close', gone);
    socket.on('error', gone);
    // The browser hung up (closed, or its service worker stopped). HTTP sockets stay half open
    // after that, so this side is closed too, or the browser would still count as connected.
    socket.on('end', () => {
      gone();
      socket.destroy();
    });
    let buf: Buffer = head;
    const read = (chunk: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      for (;;) {
        const f = readFrame(buf);
        if (f === undefined) return; // wait for the rest
        if (f === null) {
          gone();
          socket.destroy();
          return;
        }
        buf = buf.subarray(f.size);
        if (f.op === 0x8) {
          gone();
          socket.end(wsFrame(0x8, Buffer.alloc(0)));
          return;
        }
        if (f.op === 0x9) socket.write(wsFrame(0xa, f.data));
        else if (f.op === 0x1) this.hello(socket, f.data);
      }
    };
    socket.on('data', read);
    if (head.length) read(Buffer.alloc(0));
  }

  /** Text frames are the extension's hello (with its version) and keep-alives, which need no answer. */
  private hello(socket: Duplex, data: Buffer): void {
    try {
      const m = JSON.parse(data.toString('utf8'));
      if (m && m.type === 'hello' && typeof m.version === 'string' && this.peers.has(socket)) {
        this.peers.set(socket, m.version.slice(0, 20));
        this.onStatus();
      }
    } catch {
      /* a keep-alive */
    }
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

/** Whether CP Forge (in another VS Code window) answers on this port. */
function isCpForge(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/cpforge/ping', timeout: 2000 }, (res) => {
      let text = '';
      res.on('data', (c: Buffer) => (text += c.toString('utf8')));
      res.on('end', () => {
        try {
          resolve(JSON.parse(text).app === 'CP Forge');
        } catch {
          resolve(false);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

/**
 * One WebSocket frame from a browser: undefined while bytes are missing, null when it is not
 * acceptable (unmasked, fragmented or too large; browsers send none of those here).
 */
export function readFrame(b: Buffer): { op: number; data: Buffer; size: number } | null | undefined {
  if (b.length < 2) return undefined;
  const fin = b[0] & 0x80;
  const op = b[0] & 0x0f;
  if (!fin || !(b[1] & 0x80)) return null;
  let len = b[1] & 0x7f;
  let at = 2;
  if (len === 126) {
    if (b.length < 4) return undefined;
    len = b.readUInt16BE(2);
    at = 4;
  } else if (len === 127) return null;
  if (len > WS_MAX) return null;
  if (b.length < at + 4 + len) return undefined;
  const mask = b.subarray(at, at + 4);
  const data = Buffer.alloc(len);
  for (let i = 0; i < len; i++) data[i] = b[at + 4 + i] ^ mask[i & 3];
  return { op, data, size: at + 4 + len };
}

/** A WebSocket frame from the server (servers never mask). */
export function wsFrame(op: number, data: Buffer): Buffer {
  const n = data.length;
  let head: Buffer;
  if (n < 126) head = Buffer.from([0x80 | op, n]);
  else if (n < 65536) head = Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | op;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, data]);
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
