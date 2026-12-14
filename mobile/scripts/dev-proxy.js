/* eslint-disable no-console */
// Proxy de DESENVOLVIMENTO: expõe a API local (localhost:5000) na rede pela porta 5050.
// Útil quando o firewall bloqueia o processo do backend mas permite o Node
// (ex.: máquina sem admin). Uso: npm run proxy  — e EXPO_PUBLIC_API_URL=http://<IP>:5050
const http = require('http');

const TARGET_HOST = process.env.PROXY_TARGET_HOST || 'localhost';
const TARGET_PORT = Number(process.env.PROXY_TARGET_PORT || 5000);
const PORT = Number(process.env.PROXY_PORT || 5050);

const server = http.createServer((req, res) => {
  const upstream = http.request(
    {
      host: TARGET_HOST,
      port: TARGET_PORT,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: `${TARGET_HOST}:${TARGET_PORT}` },
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    console.error(`[proxy] ${req.method} ${req.url} -> ${err.message}`);
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'API local indisponível. O backend está rodando na porta 5000?' }));
  });
  req.pipe(upstream);
  console.log(`[proxy] ${req.method} ${req.url}`);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[proxy] http://0.0.0.0:${PORT} -> http://${TARGET_HOST}:${TARGET_PORT}`);
});
