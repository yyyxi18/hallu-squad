import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { VERDICTS } from './src/engine/state.js';
import { case001 } from './src/data/case001.js';

try {
  loadEnvFile(fileURLToPath(new URL('.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT || 8000);
const endpoint = process.env.LLM_ENDPOINT?.trim().replace(/\/+$/, '');
const model = process.env.LLM_MODEL?.trim();
const apiKey = process.env.LLM_API_KEY?.trim();
const clueTexts = new Set(case001.npcs.flatMap((npc) => npc.dialogues.map((dialogue) => dialogue.givesClue).filter(Boolean)));
const persona = '你是《幻覺調查局》的鑑識教官。用繁體中文，以兩到四句簡短的反問或方向性提示，引導玩家回到原始資料查證。區分來源查不到與來源不支持主張。不要直接公布答案，也不要捏造案件事實。';
const mimeTypes = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  webp: 'image/webp',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function instructorHint(req, res) {
  if (!endpoint) {
    res.writeHead(204).end();
    return;
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    sendJson(res, 415, { error: '請使用 JSON 格式' });
    return;
  }

  let player;
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body) > 8192) {
        sendJson(res, 413, { error: '提示請求過大' });
        return;
      }
    }
    player = JSON.parse(body);
  } catch {
    sendJson(res, 400, { error: '無法讀取提示請求' });
    return;
  }

  const lines = case001.claims.map(({ id, text }) => {
    const mark = player?.marks?.[id];
    const label = typeof mark === 'string' && Object.hasOwn(VERDICTS, mark) ? VERDICTS[mark] : '尚未標記';
    return id + '：' + text + '（玩家標記：' + label + '）';
  });
  const clues = Array.isArray(player?.clues) ? player.clues.filter((clue) => clueTexts.has(clue)) : [];
  const context = [
    '案件：' + case001.title + '。' + case001.client.question,
    ...lines,
    clues.length ? '玩家已取得的線索：' + clues.join('；') : '',
    '請給玩家一個方向性提示。',
  ].filter(Boolean).join('\n');

  try {
    const response = await fetch(endpoint + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: 'Bearer ' + apiKey } : {}),
      },
      body: JSON.stringify({
        model: model || undefined,
        messages: [{ role: 'system', content: persona }, { role: 'user', content: context }],
        max_tokens: 1000,
        temperature: 0.7,
        stream: false,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('模型服務回應失敗');
    const data = await response.json();
    const hint = data?.choices?.[0]?.message?.content;
    if (typeof hint !== 'string' || !hint.trim()) throw new Error('模型未提供提示');
    sendJson(res, 200, { hint: hint.trim() });
  } catch {
    sendJson(res, 502, { error: '模型服務暫時無法提供提示' });
  }
}

const server = createServer(async (req, res) => {
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)) {
    res.writeHead(403).end();
    return;
  }
  const path = req.url.split('?')[0];
  if (path === '/api/instructor-hint' && req.method === 'POST') {
    await instructorHint(req, res);
    return;
  }

  const file = path === '/' ? '/index.html' : path;
  const isAsset = file === '/index.html' || /^\/src\/art\/(?:hub|school|archive|instructor)\.webp$/.test(file) || /^\/src\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(js|css)$/.test(file);
  if (!isAsset || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }

  try {
    const body = await readFile(new URL('.' + file, import.meta.url));
    res.writeHead(200, { 'Content-Type': mimeTypes[file.split('.').at(-1)] });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end();
  }
});

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`無法啟動遊戲：本機 ${port} 埠已被占用。請在 .env 將 PORT 改成未使用的埠號後重新啟動。`);
  process.exitCode = 1;
});

server.listen(port, '127.0.0.1', () => {
  console.log('遊戲網址：http://127.0.0.1:' + port + '/');
  console.log(endpoint ? '教官已設定模型服務。' : '教官使用內建提示。');
});
