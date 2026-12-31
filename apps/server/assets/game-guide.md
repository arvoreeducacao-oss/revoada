# Como fazer um jogo para a Revoada

Um jogo da Revoada é um site. Ele abre dentro da sala, com a voz de todo mundo ligada. Publique o jogo onde quiser, num endereço `https` aberto na internet. Depois, na Revoada, vá em Jogos › Colocar um jogo e mande o endereço. O jogo entra na lista quando alguém aprova. Até lá, só você e quem aprova conseguem abrir.

## O que muda em relação a um site comum

- O jogo roda numa janela isolada. Ele não acessa a Revoada, nem a conta de ninguém, nem outro site.
- Imagem, som, fonte e biblioteca precisam estar no mesmo endereço do jogo. Link de CDN não carrega.
- A Revoada busca os arquivos do jogo e entrega para a sala. Só passa leitura: cookie, login, WebSocket e formulário que manda dados para um endereço não funcionam (o `submit` tratado na própria página funciona). Para jogar em grupo, use o objeto `revoada`, logo abaixo.
- O jogo não alcança o microfone nem a câmera. Para gravar a voz, use `revoada.record`.
- Prefira caminhos relativos, como `img/fundo.png`. O que começa com `/` também abre, menos dentro de `new FontFace` e de `import` escrito à mão.
- O endereço que o jogo vê é o da Revoada. Não escolha a tela pelo `location.pathname`.
- `new Worker` só funciona a partir de um `blob:`.
- `localStorage` funciona e guarda até 200 KB por pessoa, no aparelho dela.
- A tela pode ter qualquer tamanho. Ajuste o jogo a `window.innerWidth` e `window.innerHeight`, e ao redimensionar.

Um jogo para uma pessoa só já funciona assim, sem nada mais.

## Jogar com a sala

A Revoada coloca o objeto `revoada` na página antes dos seus scripts. Não importe nada. Fora da Revoada esse objeto não existe, então teste a sala mandando o endereço: você joga mesmo antes da aprovação.

```js
revoada.ready(() => {
  revoada.me;       // { id, name, avatar } da pessoa que está jogando
  revoada.players;  // todo mundo que está no jogo agora, na ordem de chegada
  revoada.host;     // quem conduz a partida; se essa pessoa sai, passa para outra
  revoada.isHost;   // true só na tela de quem conduz
  revoada.state;    // o estado que todos veem igual
});
```

### Estado: o que todos precisam ver igual

`revoada.set({ chave: valor })` muda o estado para todo mundo, inclusive para você. Cada chave é trocada inteira. Uma chave com valor `null` é apagada. Quem chega no meio recebe o estado pronto.

```js
revoada.on("state", (state, patch, from) => draw(state));
revoada.set({ round: 2 });
```

Se duas pessoas mudam a mesma chave ao mesmo tempo, vale a última. Dê uma chave para cada pessoa, como `` `score:${revoada.me.id}` ``, e ninguém apaga a mudança de ninguém. Sorteio, cronômetro e virada de rodada ficam só com quem conduz: `if (revoada.isHost) ...`.

### Mensagem: o que acontece e passa

`revoada.send(data)` manda para os outros. `revoada.send(data, playerId)` manda para uma pessoa só, como as cartas da mão dela.

```js
revoada.on("message", (data, from) => shake(from.id));
revoada.send({ type: "hit" });
```

### Quem está no jogo

```js
revoada.on("players", (players) => drawPlayers(players));
revoada.leave(); // sai do jogo e volta para a sala
```

Limites: 60 envios por segundo por pessoa, 32 KB por envio e 256 KB de estado. Para posição de personagem, mande no máximo 20 vezes por segundo.

## Gravar a voz

`revoada.record(ms)` grava até esse tempo, no máximo 60 segundos, e devolve `{ audio, ms }`: o som num `Blob` e quanto ele durou. Devolve `null` se a pessoa não deixar ou se não houver microfone. Na primeira vez a Revoada pergunta à pessoa. Durante a gravação, a sala não ouve quem grava.

```js
revoada.on("recording", ({ ms, level }) => drawLevel(level)); // 20 vezes por segundo, de 0 a 1
const take = await revoada.record(8000);
if (take) new Audio(URL.createObjectURL(take.audio)).play();
revoada.stopRecording(); // termina antes do tempo
```

## Jogo com servidor

Use um servidor quando ninguém da sala pode ver tudo, como nas cartas escondidas, ou quando o jogo guarda coisas entre as partidas. Diga na página qual é o caminho dele, no mesmo site:

```html
<meta name="revoada-server" content="live">
```

Quando a sala abre o jogo, a Revoada liga um WebSocket para esse caminho, um por partida. O navegador nunca fala com ele direto.

```js
revoada.send({ type: "play", card: 3 }, "server");
revoada.on("server", (data) => draw(data));
```

O servidor recebe um JSON por mensagem:

- `{ t: "match", id, players, host, state }`, a primeira de todas. Ela vem de novo, com o mesmo `id`, se a ligação cair e voltar.
- `{ t: "players", players, host }`, quando alguém entra ou sai.
- `{ t: "message", from, data }`, o que uma pessoa mandou. O `from` é o `id` dela, conferido pela Revoada.

E responde com:

- `{ t: "send", data, to }`, para uma pessoa. Sem `to`, vai para todas.
- `{ t: "set", patch }`, que muda o estado, como `revoada.set`.

Quem acabou de abrir o jogo ainda não ouviu nada: mande um `{ type: "hello" }` ao servidor dentro do `revoada.ready` e responda com o que a pessoa precisa ver. Uma mensagem do servidor pode ter até 256 KB. Se ele ficar 30 segundos fora do ar, a Revoada fecha a partida.

## Nome e capa

A Revoada usa o `<title>` como nome, se você não escrever outro. A capa é a imagem de `og:image`, do próprio site, de preferência quadrada, de 512 por 512:

```html
<meta property="og:image" content="capa.png">
```

## Mudar o jogo depois

Publique a versão nova no mesmo endereço e ela já vale para a sala. Se o endereço mudar, o jogo volta para aprovação.

## Exemplo completo

```html
<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<title>Quem aperta mais</title>
<button id="tap">Aperte</button>
<ul id="scores"></ul>
<script>
  const draw = () => {
    scores.replaceChildren(...revoada.players.map((player) => {
      const row = document.createElement("li");
      row.textContent = `${player.name}: ${revoada.state[`score:${player.id}`] ?? 0}`;
      return row;
    }));
  };
  revoada.ready(() => {
    const mine = `score:${revoada.me.id}`;
    tap.onclick = () => revoada.set({ [mine]: (revoada.state[mine] ?? 0) + 1 });
    revoada.on("state", draw);
    revoada.on("players", draw);
    draw();
  });
</script>
</html>
```
