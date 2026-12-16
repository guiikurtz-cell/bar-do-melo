'use strict';
/*
 * Bar do MELO — servidor multiplayer.
 *
 * Serve a página (public/index.html) e sincroniza as salas em tempo real
 * via WebSocket (biblioteca `ws`). Sem contas, sem login, sem banco de
 * dados: tudo vive na memória enquanto o processo estiver no ar.
 *
 * Protocolo (JSON):
 *   cliente -> servidor: join, name, move, chat, react, screen, mic,
 *                        share-start, share-stop, rtc (sinalização WebRTC)
 *   servidor -> cliente: welcome, peer-join, peer-leave, name, move, chat,
 *                        react, screen, mic, share-start, share-stop, rtc
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const INDEX = path.join(__dirname, 'public', 'index.html');
const REACTIONS = ['⚽', '🎉', '😱', '👏', '😂', '🚀', '🍺', '🎙️', '📣'];
// Reações com limite de 2 por minuto por usuário (igual ao código original).
const LIMITED = new Set(['🚀', '🍺', '🎙️', '📣']);

/* ---------------- HTTP: só a página e um health-check ---------------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    fs.readFile(INDEX, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Página não encontrada no servidor.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
      });
      res.end(data);
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Não encontrado.');
});

/* ---------------- Salas ---------------- */
// roomCode -> { clients: Map<id, client>, screen, sharerId, nextColor }
// client = { id, ws, room, name, x, z, tx, tz, seat, speaking, color,
//            limits: Map<emoji, number[]>, chatTimes: number[], moveTimes: number[] }
const rooms = new Map();
let nextId = 1;

function getRoom(code) {
  let room = rooms.get(code);
  if (!room) {
    room = { clients: new Map(), screen: null, sharerId: null, nextColor: 0 };
    rooms.set(code, room);
  }
  return room;
}

function publicState(c) {
  return {
    id: c.id, name: c.name, color: c.color,
    x: c.x, z: c.z, tx: c.tx, tz: c.tz, seat: c.seat, speaking: c.speaking,
  };
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function broadcast(room, obj, exceptId) {
  const raw = JSON.stringify(obj);
  for (const c of room.clients.values()) {
    if (c.id !== exceptId && c.ws.readyState === c.ws.OPEN) c.ws.send(raw);
  }
}

/* ---------------- Validação / limpeza ---------------- */
const cleanRoom = (v) =>
  typeof v === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(v) ? v : null;
const cleanName = (v) => {
  const n = typeof v === 'string' ? v.trim().slice(0, 14) : '';
  return n || 'Convidado';
};
const num = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
function cleanSeat(v) {
  if (!v || typeof v !== 'object') return null;
  const seat = {
    x: num(v.x, -40, 40, 0),
    z: num(v.z, -5, 10, 0),
    y: num(v.y, 0, 3, 0),
    a: num(v.a, -Math.PI * 2, Math.PI * 2, Math.PI),
  };
  // Assento independente de tela: fileira + posição relativa (-1 a 1).
  if (typeof v.row === 'number' && typeof v.u === 'number') {
    seat.row = Math.max(0, Math.min(2, Math.round(v.row)));
    seat.u = num(v.u, -1, 1, 0);
  }
  return seat;
}
function cleanScreen(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.kind === 'off') return { kind: 'off' };
  if (v.kind === 'youtube' && typeof v.videoId === 'string' && /^[\w-]{11}$/.test(v.videoId)) {
    return { kind: 'youtube', videoId: v.videoId };
  }
  if (v.kind === 'video' && typeof v.url === 'string' && v.url.length <= 2048) {
    try {
      const u = new URL(v.url);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return { kind: 'video', url: u.href };
      }
    } catch { /* URL inválida: ignora */ }
  }
  return null;
}
// Janela deslizante: no máximo `max` eventos por minuto.
function withinLimit(times, max) {
  const now = Date.now();
  while (times.length && now - times[0] > 60000) times.shift();
  if (times.length >= max) return false;
  times.push(now);
  return true;
}

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

wss.on('connection', (ws) => {
  let client = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    /* --- entrar na sala --- */
    if (msg.type === 'join') {
      if (client) return; // já entrou
      const code = cleanRoom(msg.room);
      if (!code) { send(ws, { type: 'error', message: 'Código de sala inválido.' }); return; }
      const room = getRoom(code);
      client = {
        id: 'u' + nextId++,
        ws,
        room: code,
        name: cleanName(msg.name),
        color: room.nextColor++,
        x: num(msg.x, -40, 40, 0), z: num(msg.z, -5, 10, 3),
        tx: num(msg.x, -40, 40, 0), tz: num(msg.z, -5, 10, 3),
        seat: null, speaking: false,
        limits: new Map(), chatTimes: [], moveTimes: [],
      };
      room.clients.set(client.id, client);
      send(ws, {
        type: 'welcome',
        id: client.id,
        color: client.color,
        peers: [...room.clients.values()].filter((c) => c.id !== client.id).map(publicState),
        screen: room.screen,
        sharerId: room.sharerId,
      });
      broadcast(room, { type: 'peer-join', peer: publicState(client) }, client.id);
      return;
    }

    if (!client) return; // tudo o resto exige ter entrado
    const room = rooms.get(client.room);
    if (!room) return;

    switch (msg.type) {
      case 'name': {
        client.name = cleanName(msg.name);
        broadcast(room, { type: 'name', id: client.id, name: client.name }, client.id);
        break;
      }
      case 'move': {
        // No máximo ~25 atualizações por segundo por pessoa.
        const now = Date.now();
        client.moveTimes = client.moveTimes.filter((t) => now - t < 1000);
        if (client.moveTimes.length >= 25) return;
        client.moveTimes.push(now);
        client.x = num(msg.x, -40, 40, client.x);
        client.z = num(msg.z, -5, 10, client.z);
        client.tx = num(msg.tx, -40, 40, client.tx);
        client.tz = num(msg.tz, -5, 10, client.tz);
        client.seat = cleanSeat(msg.seat);
        broadcast(room, {
          type: 'move', id: client.id,
          x: client.x, z: client.z, tx: client.tx, tz: client.tz, seat: client.seat,
        }, client.id);
        break;
      }
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 500) : '';
        if (!text || !withinLimit(client.chatTimes, 30)) return;
        broadcast(room, { type: 'chat', id: client.id, name: client.name, text }, client.id);
        break;
      }
      case 'react': {
        if (!REACTIONS.includes(msg.emoji)) return;
        if (LIMITED.has(msg.emoji)) {
          const times = client.limits.get(msg.emoji) || [];
          if (!withinLimit(times, 2)) {
            send(ws, { type: 'react-denied', emoji: msg.emoji });
            return;
          }
          client.limits.set(msg.emoji, times);
        }
        broadcast(room, { type: 'react', id: client.id, emoji: msg.emoji }, client.id);
        break;
      }
      case 'screen': {
        const screen = cleanScreen(msg.screen);
        if (!screen) return;
        // Colocar um link encerra uma transmissão de tela em andamento.
        if (room.sharerId && room.sharerId !== client.id) {
          broadcast(room, { type: 'share-stop', id: room.sharerId });
        }
        if (room.sharerId === client.id) room.sharerId = null;
        room.screen = screen.kind === 'off' ? null : { ...screen, by: client.id, byName: client.name };
        broadcast(room, { type: 'screen', screen: room.screen, by: client.id, byName: client.name }, client.id);
        break;
      }
      case 'mic': {
        client.speaking = !!msg.speaking;
        broadcast(room, { type: 'mic', id: client.id, speaking: client.speaking }, client.id);
        break;
      }
      case 'share-start': {
        // Quem transmite por último fica com o telão.
        if (room.sharerId && room.sharerId !== client.id) {
          broadcast(room, { type: 'share-stop', id: room.sharerId });
        }
        room.sharerId = client.id;
        room.screen = null;
        broadcast(room, { type: 'share-start', id: client.id, name: client.name }, client.id);
        break;
      }
      case 'share-stop': {
        if (room.sharerId === client.id) {
          room.sharerId = null;
          broadcast(room, { type: 'share-stop', id: client.id }, client.id);
        }
        break;
      }
      case 'rtc': {
        // Sinalização WebRTC (oferta/resposta/ICE) só dentro da sala.
        const target = room.clients.get(msg.to);
        if (target && msg.data && typeof msg.data === 'object') {
          send(target.ws, { type: 'rtc', from: client.id, data: msg.data });
        }
        break;
      }
      default:
        break;
    }
  });

  const leave = () => {
    if (!client) return;
    const room = rooms.get(client.room);
    const id = client.id;
    client = null;
    if (!room) return;
    room.clients.delete(id);
    if (room.sharerId === id) {
      room.sharerId = null;
      broadcast(room, { type: 'share-stop', id });
    }
    broadcast(room, { type: 'peer-leave', id });
    if (room.clients.size === 0) rooms.delete(roomCodeOf(room));
  };
  // A sala vazia é removida pelo código guardado no cliente que saiu.
  function roomCodeOf(room) {
    for (const [code, r] of rooms) if (r === room) return code;
    return null;
  }
  ws.on('close', leave);
  ws.on('error', leave);
});

// Ping periódico para derrubar conexões mortas (presença confiável).
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);
wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Bar do MELO no ar em http://localhost:${PORT}`);
});
