// Only expose this single file, never the downloads or repository directory.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [file, host = '127.0.0.1', port = '4182', path = '/'] = process.argv.slice(2);
createServer((req, res) => {
  if (req.url?.split('?')[0] !== path || !['HEAD', 'GET'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  const page = readFileSync(file);
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': page.length,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  res.end(page);
}).listen(Number(port), host, () => console.log('http://' + host + ':' + port + path));
