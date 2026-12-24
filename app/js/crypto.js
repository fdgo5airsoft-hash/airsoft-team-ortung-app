// Teamcode: 16 Zeichen à 5 Bit = 80 Bit Zufall. Ohne verwechselbare Zeichen (0/O, 1/I/L, U).
const ABC = '23456789ABCDEFGHJKMNPQRSTVWXYZ+='.slice(0, 30) + '01';
const enc = new TextEncoder(), dec = new TextDecoder();
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => ABC[b & 31]).join('');
export const cleanCode = s => {
  const c = String(s).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  return c.length === 16 && [...c].every(x => ABC.includes(x)) ? c : null;
};
export const showCode = c => c.match(/.{4}/g).join('-');
export async function openTeam(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const p = info => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('airsoft-mesh-v1'), info: enc.encode(info) });
  const key = await crypto.subtle.deriveKey(p('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const id = new Uint8Array(await crypto.subtle.deriveBits(p('topic'), base, 128));
  return {
    topic: 'am1/' + [...id].map(b => b.toString(16).padStart(2, '0')).join(''),
    async seal(obj) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
      const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12);
      return out;
    },
    async open(buf) { // null bei fremden oder kaputten Paketen
      try {
        const b = new Uint8Array(buf);
        return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))));
      } catch { return null; }
    },
  };
}
// Einladung: Link mit Code hinter dem #, der Teil geht nie an den Webserver
export const makeInvite = (base, code, server, side) =>
  `${base.split('#')[0]}#code=${code}${server ? '&s=' + encodeURIComponent(server) : ''}${side ? '&g=1' : ''}`;
export function readInvite(text) {
  const t = String(text).trim(), i = t.indexOf('#');
  if (i >= 0) {
    const q = new URLSearchParams(t.slice(i + 1)), code = cleanCode(q.get('code') || '');
    const s = q.get('s');
    return code && { code, server: s && /^wss?:\/\//.test(s) ? s : null, ...(q.get('g') === '1' && { side: 1 }) };
  }
  const code = cleanCode(t);
  return code && { code, server: null };
}
