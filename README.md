# Vídeokê

Sistema de videokê para a TV, feito para rodar no navegador. As músicas são vídeos de karaokê do YouTube.

## O que tem

- **Músicas**: cadastre vídeos de karaokê do YouTube com título, artista, gênero, década, idioma, energia e um trecho da letra. Dá para exportar e importar o catálogo em JSON.
- **Conferir o catálogo**: um botão testa todas as músicas do catálogo (quatro ao mesmo tempo) e marca as que saíram do ar ou que o dono bloqueou para tocar fora do YouTube. Vídeos somem com o tempo; isso evita a música falhar bem na hora de cantar. As marcadas podem ser tiradas de uma vez.
- **Catálogo que vem junto**: o arquivo `catalogo-videoke.json` na raiz do projeto traz 130 músicas já conferidas (todas tocam fora do YouTube). Na aba Músicas, o botão "Carregar as músicas que vêm com o app" põe todas no catálogo daquele aparelho, sem precisar do arquivo em mãos.
- **Procurar no YouTube**: digite o nome da música ou do artista e o app abre a busca de karaokê numa aba nova. Ao colar o link do vídeo escolhido, título e artista são preenchidos sozinhos (com um botão para trocar os dois de lugar) e o app testa na hora se aquele vídeo pode tocar fora do YouTube, avisando antes de você cadastrar. Não precisa de chave nem de cadastro em nada.
- **Participantes**: cadastre pessoas e grupos (com os membros).
- **Fila de espera**: ponha músicas na fila, diga quem canta, suba, desça ou tire da fila.
- **Não lembro a música**: perguntas guiadas (estilo, época, artista ou banda, idioma, calma ou agitada, palavras da letra) que mostram as músicas que combinam.
- **Palco**: toca a próxima da fila em tela grande e mostra quem vem a seguir.
- **Fila pelo celular**: na mesma página do microfone, cada pessoa busca a música no catálogo da TV e entra na fila sozinha, sem precisar ir até o computador. O nome digitado vira o cantor na fila (e é cadastrado como participante, se ainda não existir), e o celular mostra a posição na fila e as próximas músicas.
- **Celular como microfone**: a TV mostra um QR code. A pessoa aponta a câmera do celular, abre a página e toca em Conectar. A voz vai para a TV, sai na caixa de som (com volume ajustável) e entra na nota. Vários celulares podem cantar juntos, bom para grupos. O celular serve só de microfone; vídeo, letra e nota ficam na TV.
- **Nota no fim da música**: com o microfone ligado, a nota (40 a 100) mede presença, afinação e firmeza da voz. Sem microfone, os jurados digitam a nota.
- **Disputa**: escolha pessoas e/ou grupos. Na vez de cada um, ele escolhe as músicas e o sistema acrescenta uma, parecida com as que o competidor anterior escolheu (por gênero, década, artista, idioma e energia), sem repetir. O placar ordena pela média das notas.

Tudo fica salvo no próprio navegador.

## Como funciona a conexão do celular

O celular manda a voz direto para a TV pela internet/rede Wi-Fi (WebRTC). Para os dois se acharem, o app usa o servidor gratuito do [PeerJS](https://peerjs.com). O celular só libera o microfone em site com `https`, por isso o app precisa estar publicado (por exemplo, no GitHub Pages).

Para testar com um servidor PeerJS local: abra a TV com `?sinal=127.0.0.1:9000` e o celular com `&sinal=127.0.0.1:9000`.

## Como abrir

O navegador só libera o microfone em `https` ou `localhost`, e o app usa módulos JavaScript, então ele precisa ser servido por um servidor (abrir o arquivo com dois cliques não funciona).

No computador ligado à TV, dentro da pasta do projeto:

```bash
python3 -m http.server 8000
# ou: npx serve .
```

Depois abra `http://localhost:8000` no navegador e coloque em tela cheia (F11).

## Limitações conhecidas

- A nota não compara com o cantor original, porque o YouTube não fornece a melodia. Ela avalia a voz de quem canta.
- Alguns vídeos do YouTube não permitem ser tocados fora do site. Nesse caso o app avisa e pula.
- Use fone ou deixe o microfone longe da caixa de som, para a música não contar como voz.

## Testes

```bash
node tests/run.mjs
```

## Próximos passos

- Reconhecer a música cantarolando um trecho (serviço externo, como ACRCloud).

## Bibliotecas incluídas

- `vendor/peerjs.min.js`: PeerJS 1.5.5 (licença MIT)
- `vendor/qrcode.mjs`: qrcode-generator (licença MIT)
