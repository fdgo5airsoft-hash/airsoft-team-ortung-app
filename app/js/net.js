import { openTeam } from './crypto.js';
export const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
// Schnittstelle jeder Verbindung (Mobilfunk, Simulation, später LoRa): start(), send(paket), stop(), onPacket, onStatus
export class CellNet {
  clients = [];
  constructor(code, server) { this.code = code; this.urls = server ? [server] : RELAYS; }
  async start() {
    this.team = await openTeam(this.code);
    if (this.stopped) return;
    this.clients = this.urls.map(url => {
      const c = window.mqtt.connect(url, {
        clientId: 'am' + Math.random().toString(36).slice(2, 14), clean: true, keepalive: 20,
        reconnectPeriod: 3000, connectTimeout: 10000, queueQoSZero: false, resubscribe: true,
      });
      c.on('connect', () => c.subscribe(this.team.topic, () => this.status()));
      c.on('close', () => this.status());
      c.on('error', () => this.status());
      c.on('message', async (_, buf) => {
        if (buf.length > 2048) return;
        const k = await this.team.open(buf);
        if (k && !this.stopped) this.onPacket?.(k);
      });
      return c;
    });
  }
  get online() { return this.clients.some(c => c.connected); }
  status() { if (!this.stopped) this.onStatus?.(this.online); }
  async send(k) {
    if (!this.online) return false;
    const b = await this.team.seal(k);
    for (const c of this.clients) if (c.connected) c.publish(this.team.topic, b, { qos: 0 });
    return true;
  }
  wake() { for (const c of this.clients) if (!c.connected) c.reconnect(); }
  stop() { this.stopped = true; for (const c of this.clients) c.end(); }
}
