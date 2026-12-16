# 🍻 Bar do MELO — versão multiplayer

Bar virtual 3D no navegador, agora **com amigos na mesma sala de verdade**:
todo mundo se vê na arquibancada, anda, senta, conversa no chat, reage
(foguetes, garrafa no telão, narração, bola) e assiste ao mesmo telão.

- **Salas por link:** o código da sala vai no endereço, ex.:
  `https://seu-bar.onrender.com/#jogo-de-domingo` (também aceita
  `?sala=jogo-de-domingo`). Quem abre o mesmo link cai na mesma sala.
  O botão **🔗 Convidar amigos** copia o link pronto para mandar no WhatsApp.
- **Sincroniza em tempo real:** presença (entrar/sair), nome editável,
  posição e assento do boneco, chat, reações (com o limite original de
  2 por minuto para 🚀, 🍺 e 🎙️, conferido também no servidor), o link
  do telão (YouTube ou vídeo direto) e o anel verde de quem está falando.
- **Transmissão de tela:** quem clica em **🖥️ Transmitir minha tela**
  mostra a tela no telão de todo mundo, via WebRTC direto entre os
  navegadores (o servidor só apresenta as pessoas umas às outras).
- **Qualidade Full HD 60fps:** a transmissão (tela e OBS) mira
  **1920×1080 a 60fps**, com teto de **12 Mbps por amigo** e
  preferência por manter a resolução. Para chegar lá, a **fonte**
  precisa estar nessa qualidade: jogo/monitor em 1920×1080 60fps e,
  no OBS, **Configurações → Vídeo** com resolução de base e de saída
  em 1920×1080 e FPS em 60. Ao começar a transmitir, o chat mostra a
  resolução/fps realmente capturados. A rede manda no resultado final:
  quem transmite envia uma cópia para cada amigo (3 amigos ≈ até
  36 Mbps de upload), e se a conexão de quem transmite ou de quem
  assiste não aguentar, o navegador reduz a qualidade sozinho para a
  imagem não travar.
- **Sem contas, sem login, sem banco de dados.** Tudo vive na memória do
  servidor enquanto ele estiver no ar.

## Limites que você precisa saber

- **Microfone:** o botão **🎤 Microfone** transmite a voz de verdade para
  todo mundo da sala (WebRTC direto entre os navegadores), com
  cancelamento de eco e redução de ruído. Quem está com o microfone
  desligado continua escutando quem ligou. O anel verde no boneco mostra
  quem está falando.
- **Som da transmissão de tela:** é limitação do navegador — aba do
  navegador dá para compartilhar só com o áudio dela; janela de programa
  geralmente vai sem som; tela inteira leva o som do sistema inteiro,
  incluindo o Discord. Para isolar o som do jogo, use a opção do OBS
  abaixo.
- **Transmissão de tela (WebRTC sem TURN):** a conexão é direta entre os
  navegadores, usando só um servidor STUN público do Google. Na maioria
  das redes de casa funciona; em algumas redes (NAT simétrico, Wi-Fi de
  empresa/faculdade, certos provedores) a tela pode não conectar para
  alguma pessoa. Resolver isso de vez exigiria um servidor TURN, que
  normalmente é pago. Além disso, quem transmite envia uma cópia do vídeo
  para **cada** amigo (malha/mesh), então funciona bem com um grupo
  pequeno — pense em até umas 5–8 pessoas na sala.
- **Transmitir a tela só pelo computador.** Celular não consegue
  transmitir a tela pelo navegador (limite do próprio celular), mas
  consegue assistir, andar, sentar, conversar e reagir normalmente.
- **Plano gratuito hiberna:** no plano gratuito do Render o servidor
  “dorme” depois de um tempo sem ninguém (cerca de 15 minutos) e a
  primeira pessoa a abrir o link depois disso espera uns 30–60 segundos
  até ele acordar. As salas são refeitas do zero a cada reinício — como
  não há banco de dados, nada se perde além do link do telão do momento.
- **YouTube no telão:** o navegador pode bloquear o som automático do
  vídeo até a pessoa clicar em algo na página; se acontecer, é só dar
  play no telão.

## Transmitir pelo OBS (som só do jogo, sem Discord)

O botão **🎥 Transmitir pelo OBS** captura a **câmera virtual do OBS** e
uma entrada de áudio que você escolher, e joga os dois no telão da sala.
É o caminho para mostrar um jogo (programa fora do navegador) com o som
só dele. A configuração é na **sua máquina**, uma vez só:

1. No OBS, monte a cena do jogo:
   - Fonte **Captura de Janela** (ou Captura de Jogo) com a janela do jogo.
   - Fonte **Captura de Áudio do Aplicativo** (Windows) escolhendo o
     **jogo**. Como a captura é por aplicativo, o **Discord fica de fora**.
2. Clique em **Iniciar Câmera Virtual** no OBS. Isso cria a câmera
   "OBS Virtual Camera", que o Bar do Melo encontra sozinho.
3. Para o **áudio** chegar ao navegador, instale um cabo virtual
   gratuito, como o **VB-CABLE**. No OBS, em
   **Configurações → Áudio → Dispositivo de Monitoração**, escolha
   **CABLE Input**; na fonte de áudio do jogo (engrenagem → Propriedades
   avançadas de áudio), deixe a monitoração em **"Monitorar e enviar"**.
   Assim o som do jogo sai pelo cabo e aparece no navegador como uma
   entrada chamada **CABLE Output** — é ela que o Bar do Melo escolhe
   automaticamente (se não encontrar, ele mostra a lista para você
   escolher, incluindo a opção de transmitir sem áudio).
4. No Bar do Melo, clique em **🎥 Transmitir pelo OBS** e permita o
   acesso à câmera/microfone quando o navegador pedir. O chat confirma
   qual câmera e qual áudio foram usados. Para parar, clique de novo no
   mesmo botão (ou no de transmitir a tela).

Sem o cabo virtual, a imagem do OBS transmite normalmente, mas sem o som
do jogo — a câmera virtual do OBS só carrega vídeo.

## Como colocar online de graça (Render)

Você precisa criar **duas contas gratuitas** (GitHub e Render) — é a única
parte que depende de você. Ninguém precisa da sua senha: você mesmo faz
login nos sites oficiais.

1. **Crie uma conta no GitHub** (github.com), se ainda não tiver.
2. **Crie um repositório novo** (pode ser privado) chamado, por exemplo,
   `bar-do-melo`, e envie os arquivos desta pasta para ele
   (`server.js`, `package.json`, `public/index.html`, `render.yaml`,
   `README.md`). Não precisa enviar a pasta `node_modules`.
3. **Crie uma conta no Render** (render.com) — dá para entrar com a
   própria conta do GitHub.
4. No Render, clique em **New → Web Service** e conecte o repositório
   `bar-do-melo`.
5. Confira as configurações (o arquivo `render.yaml` já sugere tudo):
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type / Plan:** Free
6. Clique em **Deploy**. Em alguns minutos o Render mostra o endereço
   público, algo como `https://bar-do-melo.onrender.com`.
7. **Pronto:** abra o endereço, copie o link com o botão
   **🔗 Convidar amigos** e mande para a galera. Quem abrir cai na mesma
   sala que você.

> O endereço já vem com HTTPS, que é obrigatório para o navegador liberar
> transmissão de tela e microfone. Não precisa comprar domínio; se um dia
> quiser um domínio próprio, dá para ligar depois nas configurações do
> Render.

## Rodar no seu computador (para testar)

Requer Node.js 18 ou mais novo.

```bash
npm install
npm start
# abra http://localhost:3000
```

Para testar com “dois amigos”, abra o mesmo endereço em duas abas/janelas
(ou no celular, na mesma rede, trocando `localhost` pelo IP do computador).

Teste automático de sincronização (dois clientes simulados):

```bash
npm test
```

## Estrutura do projeto

```
server.js            Servidor Node: serve a página e sincroniza as salas
                     via WebSocket (biblioteca `ws`, a única dependência).
public/index.html    A página do bar (Three.js), com o visual e as funções
                     do código original + a camada multiplayer.
test/smoke.js        Teste com clientes simulados: presença, chat, reação,
                     posição, telão, transmissão e salas separadas.
render.yaml          Configuração pronta para o deploy no Render.
```

O servidor escuta na porta da variável de ambiente `PORT` (o Render define
isso automaticamente) ou na 3000, se ela não existir.
