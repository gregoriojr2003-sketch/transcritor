export interface DeviceIdentity {
  deviceSignature: string;
  deviceToken: string;
}

const STORAGE_TOKEN_KEY = 'gregorio_device_token_v1';

// Deterministic FNV-1a 64-bit style hex hash fallback if SubtleCrypto is unavailable
function fallbackHashHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return (part1 + part2).toUpperCase();
}

async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    }
  } catch {
    // Fallback below
  }
  return fallbackHashHex(input);
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px "Courier New", monospace';
    ctx.fillStyle = '#1c1917';
    ctx.fillText('GREGORIO-FORENSE-ID-2026', 4, 8);
    ctx.strokeStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(180, 24, 14, 0, Math.PI * 1.6);
    ctx.stroke();
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'canvas-err';
  }
}

function getWebGLSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return 'no-webgl';
    const webgl = gl as WebGLRenderingContext;
    const debugInfo = webgl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const vendor = String(webgl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '');
      const renderer = String(webgl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
      return `${vendor}|${renderer}`;
    }
    return String(webgl.getParameter(webgl.RENDERER) || 'webgl-basic');
  } catch {
    return 'webgl-err';
  }
}

function getOrCreatePersistentToken(): string {
  try {
    const existing = window.localStorage.getItem(STORAGE_TOKEN_KEY);
    if (existing && /^[A-Z0-9-]{12,48}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(10);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const generated =
      'DEV-' +
      Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    window.localStorage.setItem(STORAGE_TOKEN_KEY, generated);
    return generated;
  } catch {
    return 'DEV-EPHEMERAL';
  }
}

// Formats first 12 hex chars into a colon-separated hardware identifier (MAC-like virtual address)
function formatAsVirtualMac(hex: string): string {
  const clean = hex.replace(/[^A-F0-9]/gi, '').toUpperCase().padEnd(12, '0').slice(0, 12);
  return clean.match(/.{2}/g)?.join(':') || '00:00:00:00:00:00';
}

let cachedIdentity: DeviceIdentity | null = null;

export async function getDeviceIdentity(): Promise<DeviceIdentity> {
  if (cachedIdentity) return cachedIdentity;

  const nav = navigator as Navigator & { deviceMemory?: number };
  const traits = [
    nav.platform || '',
    nav.language || '',
    String(nav.hardwareConcurrency || 0),
    String(nav.deviceMemory || 0),
    String(nav.maxTouchPoints || 0),
    `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    getCanvasSignature(),
    getWebGLSignature(),
  ].join('||');

  const fullHash = await sha256Hex(traits);
  const virtualMac = formatAsVirtualMac(fullHash);
  const suffix = fullHash.slice(12, 20);

  cachedIdentity = {
    deviceSignature: `${virtualMac}-${suffix}`,
    deviceToken: getOrCreatePersistentToken(),
  };

  return cachedIdentity;
}
