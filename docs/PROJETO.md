# Vídeokê: resumo do projeto

Documento para continuar o trabalho em qualquer lugar (Claude no notebook, outra conversa, etc.).

## Onde está

- Código: https://github.com/cintiaamiti-ai/videoke (repositório público, branch `main`)
- Site (quando o GitHub Pages estiver ligado): https://cintiaamiti-ai.github.io/videoke/
- Página do microfone no celular: https://cintiaamiti-ai.github.io/videoke/mic.html (aberta pelo QR code da TV)

## O que foi decidido

| Assunto | Decisão |
|---|---|
| Onde roda | Na TV (Samsung, navegador Samsung Internet). Plano B: notebook ligado na TV pelo HDMI. |
| De onde vêm as músicas | Vídeos de karaokê do YouTube, tocados num player embutido. Spotify foi descartado: a política do Spotify proíbe sincronizar música com imagem/letra, a API não dá letras e, desde fev/2026, o modo de desenvolvimento exige Premium e poucos usuários. |
| Microfone | O celular (Android) vira só o microfone. Vídeo, letra e nota ficam na TV. Também dá para usar um microfone ligado no computador. |
| Repositório | Público, com GitHub Pages (grátis e com https, necessário para o celular liberar o microfone). |
| Tecnologia | App web estático em JavaScript puro, sem servidor próprio. Dados ficam salvos no navegador (localStorage). |

## O que já está pronto

1. **Músicas**: cadastro com link do YouTube, título, artista, gênero, década, idioma, energia (calma/média/agitada) e trecho da letra. Exportar/importar em JSON.
2. **Participantes**: cadastro de pessoas e de grupos (com membros).
3. **Fila de espera**: pôr na fila, dizer quem canta, subir, descer, tirar.
4. **Palco**: toca a próxima da fila em tela grande e mostra quem vem a seguir.
5. **Nota no fim da música** (40 a 100): mede presença, afinação e firmeza da voz. Não compara com o cantor original (o YouTube não dá a melodia). Sem microfone, os jurados digitam a nota.
6. **Disputa**: escolhe pessoas e/ou grupos. Na vez de cada um, ele escolhe as músicas e o sistema acrescenta uma parecida com as que o competidor anterior escolheu (por gênero, década, artista, idioma e energia), sem repetir. Placar pela média das notas.
7. **"Não lembro a música"**: perguntas guiadas (estilo, época, artista/banda, idioma, calma ou agitada, palavras da letra) que mostram as músicas que combinam.
8. **Celular como microfone**: a TV mostra um QR code; o celular abre a página, toca em Conectar e a voz vai para a TV (WebRTC, com o servidor gratuito do PeerJS para o primeiro contato). A voz sai na caixa da TV com volume ajustável e entra na nota. Vários celulares podem conectar juntos.

Testes: `node tests/run.mjs` (9 testes). A conexão celular → TV foi testada com aparelhos simulados.

## O que falta

- [ ] **Ligar o GitHub Pages**: em https://github.com/cintiaamiti-ai/videoke/settings/pages, Source = "Deploy from a branch", Branch = `main`, pasta `/ (root)`, Save. Só a dona da conta consegue fazer.
- [ ] Testar na TV Samsung: player do YouTube, QR code e voz do celular. Não há confirmação de que o navegador da Samsung recebe a voz pelo WebRTC; se falhar, usar o notebook no HDMI.
- [ ] Cadastrar as primeiras músicas (links de vídeos de karaokê do YouTube).

## Ideias para depois

- **Cantarolar para achar a música** (fase 2): precisa de serviço externo, como o ACRCloud (pago, com teste grátis) e de um pequeno servidor para guardar a chave.
- Escolher a música pelo celular e pôr na fila.

## Arquivos

- `index.html`, `css/style.css`: telas da TV
- `mic.html`: página do microfone no celular
- `js/app.js`: telas e fluxo
- `js/store.js`: dados, fila, disputa e placar
- `js/similarity.js`: escolha de música parecida
- `js/finder.js`: busca por pistas ("não lembro a música")
- `js/scoring.js`: nota pela voz e mistura dos microfones
- `js/conexao.js`: conexão celular → TV
- `vendor/`: PeerJS e gerador de QR code (licença MIT)
