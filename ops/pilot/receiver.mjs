// The other end of the second way for alerts, for a rehearsal: it checks the signature and writes the
// message down.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const secret = process.env.CRM_ALERT_SECRET;
if (!secret) throw new Error('CRM_ALERT_SECRET is missing.');

createServer((request, response) => {
  let body = '';
  request.on('data', (piece) => (body += piece));
  request.on('end', () => {
    const time = String(request.headers['x-crm-time'] ?? '');
    const given = Buffer.from(String(request.headers['x-crm-signature'] ?? ''));
    const own = Buffer.from(createHmac('sha256', secret).update(`${time}.${body}`).digest('hex'));
    const isOurs = given.length === own.length && timingSafeEqual(given, own);
    console.log(JSON.stringify({ isOurs, time, body: body.slice(0, 2000) }));
    response.writeHead(isOurs ? 204 : 401).end();
  });
}).listen(9099, '127.0.0.1');
