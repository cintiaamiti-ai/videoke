// Ajuda para cadastrar música: busca no YouTube, dados do vídeo e teste de
// bloqueio. Nada aqui precisa de chave nem de cadastro.

// Abre a busca de karaokê do YouTube numa aba nova.
export function abrirBusca(termo, abrir = (u) => window.open(u, '_blank', 'noopener')) {
  const t = (termo || '').trim();
  if (!t) return null;
  const u = new URL('https://www.youtube.com/results');
  u.searchParams.set('search_query', `karaokê ${t} playback com letra`);
  abrir(u.toString());
  return u.toString();
}

// Tira do título do vídeo as marcas de karaokê, para sobrar música e artista.
export function limparTitulo(titulo) {
  return (titulo || '')
    .replace(/[([{][^)\]}]*(karaok|playback|instrumental|vers[ãa]o|version|letra|lyrics|cover|hd|hq|4k)[^)\]}]*[)\]}]/gi, '')
    // `\b` não fecha depois de letra acentuada (Ê), por isso o lookahead.
    .replace(/\b(karaok[êe]|playback|instrumental|sem vocal|com letra|lyrics|version|vers[ãa]o)(?![\wÀ-ÿ])/gi, '')
    .replace(/[🎤🎙️⭐🔰🎵🎶📝|#]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:,./|]+|[\s\-–—:,./|]+$/g, '')
    .trim();
}

// Separa "Música - Artista" (ou o contrário) nas duas partes.
export function separarPartes(titulo) {
  const limpo = limparTitulo(titulo);
  const m = limpo.split(/\s+[-–—]\s+/);
  if (m.length >= 2) return { titulo: m[0].trim(), artista: m.slice(1).join(' - ').trim() };
  return { titulo: limpo, artista: '' };
}

// Dados públicos do vídeo pelo oEmbed do YouTube (não precisa de chave).
export async function dadosDoVideo(youtubeId, buscar = fetch) {
  const u = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${youtubeId}&format=json`;
  const r = await buscar(u);
  if (!r.ok) throw new Error('vídeo não encontrado');
  const j = await r.json();
  return { ...separarPartes(j.title), canal: j.author_name, tituloCompleto: j.title };
}

// Confere uma lista de músicas, algumas ao mesmo tempo para não demorar.
// Devolve [{ youtubeId, estado }]. `aoAndar(feitas, total)` acompanha o progresso.
// O player às vezes devolve "bloqueado" para vídeo que na verdade saiu do ar.
// O oEmbed separa os dois: 404 e 400 são vídeo que o YouTube não acha (saiu do
// ar, virou privado ou o código está errado); 401 é vídeo que existe mas não
// deixa tocar fora do YouTube.
export async function sumiuDoYoutube(youtubeId, buscar = fetch) {
  try {
    const r = await buscar(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${youtubeId}&format=json`,
    );
    return r.status === 404 || r.status === 400;
  } catch {
    return false;
  }
}

export async function conferirLista(
  musicas,
  { aoAndar, simultaneos = 4, testar = testarIncorporacao, sumiu = sumiuDoYoutube } = {},
) {
  const fila = [...musicas];
  const total = fila.length;
  const saida = [];
  let feitas = 0;
  async function trabalhar() {
    for (let m = fila.shift(); m; m = fila.shift()) {
      let estado = await testar(m.youtubeId);
      if (estado === 'bloqueado' && (await sumiu(m.youtubeId))) estado = 'sumiu';
      saida.push({ youtubeId: m.youtubeId, estado });
      aoAndar?.(++feitas, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(simultaneos, total) }, trabalhar));
  return saida;
}

// Testa se o vídeo toca fora do YouTube.
// Devolve 'ok', 'bloqueado' (o dono não deixa tocar fora do YouTube),
// 'sumiu' (o vídeo saiu do ar) ou 'indefinido'.
// Só funciona com a API do YouTube já carregada na página.
export function testarIncorporacao(youtubeId, espera = 4000) {
  return new Promise((resolve) => {
    if (!window.YT || !window.YT.Player) return resolve('indefinido');
    const caixa = document.createElement('div');
    caixa.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:180px';
    document.body.appendChild(caixa);
    let pronto = false;
    let carregou = false;
    let p;
    const terminar = (r) => {
      if (pronto) return;
      pronto = true;
      try {
        p?.destroy();
      } catch {
        /* ignora */
      }
      caixa.remove();
      resolve(r);
    };
    try {
      p = new window.YT.Player(caixa, {
        height: 180,
        width: 320,
        videoId: youtubeId,
        playerVars: { mute: 1, playsinline: 1 },
        events: {
          // 101 e 150: o dono não deixa tocar fora do YouTube.
          // 100: o vídeo saiu do ar ou virou privado.
          onError: (e) =>
            terminar([101, 150].includes(e.data) ? 'bloqueado' : e.data === 100 ? 'sumiu' : 'indefinido'),
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.PLAYING || e.data === window.YT.PlayerState.BUFFERING) terminar('ok');
          },
          onReady: (ev) => {
            carregou = true;
            ev.target.mute();
            ev.target.playVideo();
          },
        },
      });
    } catch {
      return terminar('indefinido');
    }
    // Sem erro até aqui: se o player abriu o vídeo, ele toca.
    setTimeout(() => terminar(carregou ? 'ok' : 'indefinido'), espera);
  });
}
