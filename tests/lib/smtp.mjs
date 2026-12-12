// A tiny SMTP server for password-reset mail: accepts any login and saves each mail as a JSON file.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { RUN_DIR } from './env.mjs';

export const MAIL_DIR = path.join(RUN_DIR, 'mail');

export function startSmtp(port) {
  fs.mkdirSync(MAIL_DIR, { recursive: true });
  let n = 0;
  const server = net.createServer((s) => {
    let buf = ''; let data = null; let rcpt = []; let auth = 0;
    const say = (l) => s.write(`${l}\r\n`);
    s.on('error', () => {});
    say('220 test.local ESMTP');
    s.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      for (let i = buf.indexOf('\r\n'); i >= 0; i = buf.indexOf('\r\n')) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data !== null) {
          if (line === '.') {
            n += 1;
            const raw = data.join('\r\n').replace(/=\r\n/g, '').replace(/=3D/g, '=');
            fs.writeFileSync(path.join(MAIL_DIR, `${String(n).padStart(4, '0')}.json`), JSON.stringify({ to: rcpt, raw }));
            data = null; rcpt = []; say('250 OK');
          } else data.push(line.startsWith('..') ? line.slice(1) : line);
          continue;
        }
        if (auth) { auth -= 1; say(auth ? '334 UGFzc3dvcmQ6' : '235 OK'); continue; }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') { say('250-test.local'); say('250 AUTH PLAIN LOGIN'); }
        else if (cmd === 'AUTH') { const parts = line.split(' '); if (parts[2]) say('235 OK'); else { auth = /login/i.test(parts[1]) ? 2 : 1; say('334 VXNlcm5hbWU6'); } }
        else if (cmd === 'RCPT') { rcpt.push(/<([^>]+)>/.exec(line)?.[1]); say('250 OK'); }
        else if (cmd === 'DATA') { data = []; say('354 Go'); }
        else if (cmd === 'QUIT') { say('221 Bye'); s.end(); }
        else say('250 OK');
      }
    });
  });
  return new Promise((res, rej) => { server.once('error', rej); server.listen(port, '127.0.0.1', () => res(server)); });
}

/** Mails sent to an address, oldest first. */
export function mailsTo(address) {
  if (!fs.existsSync(MAIL_DIR)) return [];
  return fs.readdirSync(MAIL_DIR).sort().map((f) => JSON.parse(fs.readFileSync(path.join(MAIL_DIR, f), 'utf8'))).filter((m) => m.to.includes(address));
}
