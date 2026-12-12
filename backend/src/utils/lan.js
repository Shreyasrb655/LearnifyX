import os from 'node:os';

// Phase 13: LAN helpers. Private IPv4 ranges (RFC 1918) plus loopback.
// The whole host must be an address: 10.0.0.1.example.com is somebody's website.
const PRIVATE_V4 = /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))(\.\d{1,3}){2,3}$/;

/** This machine's LAN IPv4 addresses (non-internal), e.g. ['192.168.1.20']. */
export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/** True for http(s)://localhost or a private-range IPv4 host, any port. */
export function isLanOrigin(origin) {
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    return hostname === 'localhost' || PRIVATE_V4.test(hostname);
  } catch {
    return false;
  }
}
