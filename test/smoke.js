'use strict';
/* Teste de fumaça: sobe o servidor e conecta dois clientes WebSocket
 * simulados na mesma sala, conferindo a sincronização entre eles. */
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3456;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function assert(cond, label) {
  if (!cond) throw new Error('FALHOU: ' + label);
  console.log('ok -', label);
}

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const queue = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const i = waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  return {
    ws,
    send: (obj) => ws.send(JSON.stringify(obj)),
    waitFor(type, timeoutMs = 3000) {
      const i = queue.findIndex((m) => m.type === type);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { type, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error(`${name}: tempo esgotado esperando "${type}"`)), timeoutMs);
      });
    },
    opened: new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    }),
  };
}

(async () => {
  try {
    // Espera o servidor responder e confere a página.
    let page = null;
    for (let i = 0; i < 50 && !page; i++) {
      try {
        const r = await fetch(BASE + '/');
        if (r.ok) page = await r.text();
      } catch { await sleep(100); }
    }
    assert(page && page.includes('Bar do MELO'), 'página carrega com o título Bar do MELO');
    assert(page.includes('Transmitir minha tela'), 'página tem o botão de transmitir a tela');
    const health = await (await fetch(BASE + '/healthz')).json();
    assert(health.ok === true, 'health-check responde ok');

    const ana = client('Ana');
    const beto = client('Beto');
    await Promise.all([ana.opened, beto.opened]);

    // Presença: Ana entra sozinha, Beto entra e os dois se veem.
    ana.send({ type: 'join', room: 'teste-123', name: 'Ana', x: -2, z: 3 });
    const welcomeAna = await ana.waitFor('welcome');
    assert(welcomeAna.peers.length === 0, 'Ana entra numa sala vazia');
    beto.send({ type: 'join', room: 'teste-123', name: 'Beto', x: 2, z: 3 });
    const welcomeBeto = await beto.waitFor('welcome');
    assert(welcomeBeto.peers.length === 1 && welcomeBeto.peers[0].name === 'Ana',
      'Beto entra e já vê a Ana na sala');
    const joinSeen = await ana.waitFor('peer-join');
    assert(joinSeen.peer.name === 'Beto', 'Ana é avisada de que o Beto entrou');

    // Nome editável.
    beto.send({ type: 'name', name: 'Beto Melo' });
    const nameSeen = await ana.waitFor('name');
    assert(nameSeen.name === 'Beto Melo', 'troca de nome sincroniza');

    // Posição / assento.
    ana.send({ type: 'move', x: -2, z: 3, tx: 1.5, tz: 1.3, seat: { x: 1.5, z: 1.3, y: 0.35, a: Math.PI } });
    const moveSeen = await beto.waitFor('move');
    assert(moveSeen.tx === 1.5 && moveSeen.seat && moveSeen.seat.y === 0.35,
      'posição e assento sincronizam');

    // Chat.
    ana.send({ type: 'chat', text: 'E aí, Beto!' });
    const chatSeen = await beto.waitFor('chat');
    assert(chatSeen.name === 'Ana' && chatSeen.text === 'E aí, Beto!', 'chat sincroniza');

    // Reação + limite de 2 foguetes por minuto.
    beto.send({ type: 'react', emoji: '⚽' });
    const reactSeen = await ana.waitFor('react');
    assert(reactSeen.emoji === '⚽', 'reação sincroniza');
    ana.send({ type: 'react', emoji: '🚀' });
    ana.send({ type: 'react', emoji: '🚀' });
    ana.send({ type: 'react', emoji: '🚀' });
    await beto.waitFor('react');
    await beto.waitFor('react');
    const denied = await ana.waitFor('react-denied');
    assert(denied.emoji === '🚀', 'terceiro foguete no minuto é barrado pelo servidor');

    // Indicador de microfone (só o anel, sem áudio).
    beto.send({ type: 'mic', speaking: true });
    const micSeen = await ana.waitFor('mic');
    assert(micSeen.speaking === true, 'indicador de quem está falando sincroniza');

    // Telão: link do YouTube para todos.
    ana.send({ type: 'screen', screen: { kind: 'youtube', videoId: 'dQw4w9WgXcQ' } });
    const screenSeen = await beto.waitFor('screen');
    assert(screenSeen.screen.kind === 'youtube' && screenSeen.screen.videoId === 'dQw4w9WgXcQ',
      'link do telão sincroniza para a sala');

    // Quem entra depois já recebe o estado atual do telão.
    const cris = client('Cris');
    await cris.opened;
    cris.send({ type: 'join', room: 'teste-123', name: 'Cris', x: 0, z: 3 });
    const welcomeCris = await cris.waitFor('welcome');
    assert(welcomeCris.peers.length === 2, 'terceira pessoa vê as outras duas');
    assert(welcomeCris.screen && welcomeCris.screen.videoId === 'dQw4w9WgXcQ',
      'quem entra depois já recebe o link atual do telão');
    await ana.waitFor('peer-join');
    await beto.waitFor('peer-join');

    // Transmissão de tela: anúncio + sinalização WebRTC repassada.
    beto.send({ type: 'share-start' });
    const shareSeen = await ana.waitFor('share-start');
    assert(shareSeen.name === 'Beto Melo', 'início da transmissão de tela é anunciado');
    await cris.waitFor('share-start');
    beto.send({ type: 'rtc', to: welcomeAna.id, data: { kind: 'offer', sdp: { type: 'offer', sdp: 'fake' } } });
    const rtcSeen = await ana.waitFor('rtc');
    assert(rtcSeen.from === welcomeBeto.id && rtcSeen.data.kind === 'offer',
      'sinalização WebRTC é repassada para a pessoa certa');
    beto.send({ type: 'share-stop' });
    await ana.waitFor('share-stop');
    await cris.waitFor('share-stop');
    console.log('ok - fim da transmissão de tela é anunciado');

    // Salas diferentes não se misturam.
    const duda = client('Duda');
    await duda.opened;
    duda.send({ type: 'join', room: 'outra-sala', name: 'Duda', x: 0, z: 3 });
    const welcomeDuda = await duda.waitFor('welcome');
    assert(welcomeDuda.peers.length === 0, 'outra sala começa vazia, sem vazar gente');

    // Saída.
    cris.ws.close();
    const leaveSeen = await ana.waitFor('peer-leave');
    assert(leaveSeen.id === welcomeCris.id, 'saída da sala é avisada');

    ana.ws.close(); beto.ws.close(); duda.ws.close();
    console.log('\nTODOS OS TESTES PASSARAM');
  } catch (err) {
    console.error('\n' + err.message);
    console.error('--- log do servidor ---\n' + serverLog);
    process.exitCode = 1;
  } finally {
    server.kill();
  }
})();
