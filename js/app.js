import * as S from './store.js';
import { Microfone } from './scoring.js';
import { buscarPorPistas, opcoes } from './finder.js';
import { abrirSala, linkDoCelular } from './conexao.js';
import { abrirBusca, conferirLista, dadosDoVideo, testarIncorporacao } from './youtube.js';
import qrcode from '../vendor/qrcode.mjs';

const $ = (sel) => document.querySelector(sel);
const esc = (t) =>
  (t ?? '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let estado = S.carregar();
const mic = new Microfone();
let player = null;
let tocando = null; // item da fila que está no palco

function salvarERender() {
  S.salvar(estado);
  render();
  avisarCelularesDaFila();
}

function nomeMusica(id) {
  const m = S.musica(estado, id);
  return m ? `${m.titulo}${m.artista ? ' — ' + m.artista : ''}` : '(música removida)';
}

function nomeCompetidor(id) {
  if (!id) return '';
  const c = S.competidor(estado, id);
  return c ? c.nome : '(removido)';
}

// ---------- Abas ----------
document.querySelectorAll('nav button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('ativa', x === b));
    document.querySelectorAll('.aba').forEach((a) => a.classList.toggle('ativa', a.id === 'aba-' + b.dataset.aba));
  }),
);

// ---------- Render ----------
function render() {
  renderCatalogo();
  renderParticipantes();
  renderFila();
  renderPalco();
  renderDisputa();
  renderPistas();
}

function opcoesMusicas() {
  return [...estado.catalogo]
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'))
    .map((m) => `<option value="${m.id}">${esc(nomeMusica(m.id))}</option>`)
    .join('');
}

// Músicas com problema achado na última conferência.
const ESTADOS_RUINS = { bloqueado: 'não toca fora do YouTube', sumiu: 'saiu do ar' };

function musicasComProblema() {
  return estado.catalogo.filter((m) => ESTADOS_RUINS[m.estadoVideo]);
}

function seloDeEstado(m) {
  const problema = ESTADOS_RUINS[m.estadoVideo];
  return problema ? `<span class="selo" title="Conferida em ${esc(m.conferidaEm || '')}">⚠️ ${problema}</span> ` : '';
}

function renderCatalogo() {
  $('#btn-tirar-quebradas').hidden = !musicasComProblema().length;
  const q = $('#busca-catalogo').value.trim().toLowerCase();
  const lista = estado.catalogo.filter((m) =>
    !q || [m.titulo, m.artista, m.genero, m.decada].join(' ').toLowerCase().includes(q),
  );
  $('#tabela-catalogo').innerHTML =
    `<tr><th>Título</th><th>Artista</th><th>Gênero</th><th>Década</th><th>Idioma</th><th>Energia</th><th></th></tr>` +
    (lista.length
      ? lista
          .map(
            (m) => `<tr>
        <td>${esc(m.titulo)}</td><td>${esc(m.artista)}</td><td>${esc(m.genero)}</td>
        <td>${esc(m.decada)}</td><td>${esc(m.idioma)}</td><td>${esc(m.energia)}</td>
        <td>${seloDeEstado(m)}<button data-fila="${m.id}">Pôr na fila</button> <button data-del-musica="${m.id}">Remover</button></td></tr>`,
          )
          .join('')
      : `<tr><td colspan="7" class="dica">Nenhuma música ainda. Adicione a primeira acima.</td></tr>`);
}

function renderParticipantes() {
  $('#lista-participantes').innerHTML =
    estado.competidores
      .map(
        (c) => `<li><span class="info"><b>${esc(c.nome)}</b> <span class="selo">${c.tipo === 'grupo' ? 'Grupo' : 'Pessoa'}</span>
        ${c.tipo === 'grupo' && c.membros.length ? `<br><small>${esc(c.membros.join(', '))}</small>` : ''}</span>
        <button data-del-part="${c.id}">Remover</button></li>`,
      )
      .join('') || '<li class="dica">Ninguém cadastrado ainda.</li>';

  const sel = $('#fila-cantor');
  const atual = sel.value;
  sel.innerHTML =
    `<option value="">Quem canta? (opcional)</option>` +
    estado.competidores.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  sel.value = atual;
}

function renderFila() {
  const sel = $('#fila-musica');
  const atual = sel.value;
  sel.innerHTML = `<option value="">Escolha a música…</option>` + opcoesMusicas();
  sel.value = atual;

  $('#contador-fila').textContent = estado.fila.length ? `(${estado.fila.length})` : '';
  $('#lista-fila').innerHTML =
    estado.fila
      .map(
        (f) => `<li><span class="info">${esc(nomeMusica(f.musicaId))}
        ${f.competidorId ? `<br><small>🎤 ${esc(nomeCompetidor(f.competidorId))}</small>` : ''}
        ${f.origem === 'sistema' ? '<span class="selo sistema">escolhida pelo sistema</span>' : ''}</span>
        <button data-mover="${f.id}" data-delta="-1" title="Subir">▲</button>
        <button data-mover="${f.id}" data-delta="1" title="Descer">▼</button>
        <button data-tirar="${f.id}">Tirar</button></li>`,
      )
      .join('') || '<li class="dica">A fila está vazia.</li>';
}

function renderPalco() {
  if (tocando) {
    const quem = nomeCompetidor(tocando.competidorId);
    $('#palco-cantor').innerHTML = `${quem ? `<b>${esc(quem)}</b> canta ` : 'Tocando '}${esc(nomeMusica(tocando.musicaId))}`;
  } else {
    $('#palco-cantor').textContent = '';
  }
  $('#palco-vazio').hidden = !!tocando;
  const prox = estado.fila.slice(0, 3);
  $('#palco-proximos').innerHTML = prox.length
    ? 'A seguir: ' +
      prox.map((f) => `${esc(nomeMusica(f.musicaId))}${f.competidorId ? ` (${esc(nomeCompetidor(f.competidorId))})` : ''}`).join(' · ')
    : '';
  $('#btn-encerrar').disabled = !tocando;
  $('#btn-pular').disabled = !tocando;
  $('#btn-tocar').disabled = !estado.fila.length;
  $('#btn-mic').textContent = mic.fontes.has('local') ? '🎙️ Microfone do computador ligado' : '🎙️ Microfone do computador';
  const n = celulares.size;
  $('#vozes').textContent = n ? `📱 ${n} celular${n > 1 ? 'es' : ''} conectado${n > 1 ? 's' : ''}` : '';
  $('#lista-celulares').innerHTML = [...celulares.values()].map((nome) => `<li>🎤 ${esc(nome)} conectado</li>`).join('');
}

function renderDisputa() {
  const d = estado.disputa;
  $('#disputa-nova').hidden = !!d;
  $('#disputa-andamento').hidden = !d;
  if (!d) {
    $('#disputa-competidores').innerHTML =
      estado.competidores
        .map(
          (c) => `<label><input type="checkbox" value="${c.id}"> ${esc(c.nome)}
          <span class="selo">${c.tipo === 'grupo' ? 'Grupo' : 'Pessoa'}</span></label>`,
        )
        .join('') || '<p class="dica">Cadastre pessoas ou grupos na aba Participantes.</p>';
    return;
  }
  $('#disputa-titulo').textContent = `${d.nome} · rodada ${d.rodada}`;
  const vez = S.proximoAEscolher(estado);
  $('#vez-titulo').textContent = vez ? `Vez de escolher: ${nomeCompetidor(vez)}` : '';
  $('#form-escolha').dataset.competidor = vez || '';
  renderOpcoesEscolha();

  $('#tabela-placar').innerHTML =
    `<tr><th>#</th><th>Quem</th><th>Músicas</th><th>Média</th><th>Total</th></tr>` +
    S.placar(estado)
      .map(
        (l, i) => `<tr><td>${i + 1}º</td><td>${esc(nomeCompetidor(l.competidorId))}</td>
        <td>${l.musicas}</td><td><b>${l.media.toFixed(1)}</b></td><td>${l.total}</td></tr>`,
      )
      .join('');
}

function renderOpcoesEscolha() {
  const q = $('#busca-escolha').value.trim().toLowerCase();
  const marcadas = new Set([...document.querySelectorAll('#opcoes-escolha input:checked')].map((i) => i.value));
  $('#opcoes-escolha').innerHTML =
    [...estado.catalogo]
      .filter((m) => !q || nomeMusica(m.id).toLowerCase().includes(q) || marcadas.has(m.id))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'))
      .map(
        (m) => `<label><input type="checkbox" value="${m.id}" ${marcadas.has(m.id) ? 'checked' : ''}>
        ${esc(nomeMusica(m.id))}</label>`,
      )
      .join('') || '<p class="dica">O catálogo está vazio. Adicione músicas na aba Músicas.</p>';
}

function preencherSelect(sel, valores, rotulo) {
  const atual = sel.value;
  sel.innerHTML = `<option value="">${rotulo}</option>` + valores.map((v) => `<option>${esc(v)}</option>`).join('');
  sel.value = valores.includes(atual) ? atual : '';
}

function renderPistas() {
  if ($('#painel-pistas').hidden) return;
  const c = estado.catalogo;
  preencherSelect($('#pista-genero'), opcoes(c, 'genero'), 'Não sei');
  preencherSelect($('#pista-decada'), opcoes(c, 'decada'), 'Não sei');
  preencherSelect($('#pista-idioma'), opcoes(c, 'idioma'), 'Não sei');
  preencherSelect($('#pista-energia'), opcoes(c, 'energia'), 'Não sei');
  $('#lista-artistas').innerHTML = opcoes(c, 'artista').map((a) => `<option value="${esc(a)}">`).join('');
  const achadas = buscarPorPistas(c, {
    genero: $('#pista-genero').value,
    decada: $('#pista-decada').value,
    artista: $('#pista-artista').value,
    idioma: $('#pista-idioma').value,
    energia: $('#pista-energia').value,
    palavras: $('#pista-palavras').value,
  }).slice(0, 12);
  $('#resultado-pistas').innerHTML =
    achadas
      .map(
        (m) => `<li><span class="info">${esc(nomeMusica(m.id))}
        <br><small>${esc([m.genero, m.decada, m.idioma, m.energia].filter(Boolean).join(' · '))}
        ${m._exata ? '' : ' · combina em parte'}</small></span>
        <button data-fila-pista="${m.id}">Pôr na fila</button></li>`,
      )
      .join('') || '<li class="dica">Nada encontrado com essas pistas. Tente tirar alguma.</li>';
}

// ---------- Catálogo ----------
// ---------- Busca no YouTube e preenchimento automático ----------

$('#form-busca-yt').addEventListener('submit', (e) => {
  e.preventDefault();
  const termo = $('#busca-yt').value.trim();
  if (!termo) return;
  abrirBusca(termo);
  avisoLink('Busca aberta numa aba nova. Copie o endereço do vídeo e cole no campo "Link do YouTube".');
});

function avisoLink(texto, tipo = '') {
  const el = $('#estado-link');
  el.hidden = !texto;
  el.textContent = texto || '';
  el.className = tipo ? `dica ${tipo}` : 'dica';
}

let ultimoLinkLido = '';

async function lerLink() {
  const bruto = $('#mus-link').value.trim();
  if (!bruto || bruto === ultimoLinkLido) return;
  ultimoLinkLido = bruto;
  const youtubeId = S.extrairYoutubeId(bruto);
  if (!youtubeId) {
    avisoLink('Não reconheci esse link do YouTube.', 'destaque');
    return;
  }
  avisoLink('Lendo os dados do vídeo…');
  let leuTitulo = false;
  try {
    const d = await dadosDoVideo(youtubeId);
    if (!$('#mus-titulo').value.trim()) $('#mus-titulo').value = d.titulo;
    if (!$('#mus-artista').value.trim()) $('#mus-artista').value = d.artista;
    $('#btn-trocar-campos').hidden = false;
    leuTitulo = true;
  } catch {
    // Vídeo sem dados públicos: segue para o teste, que é o que importa.
  }
  avisoLink('Testando se o vídeo toca fora do YouTube…');
  const r = await testarIncorporacao(youtubeId);
  const semTitulo = leuTitulo ? '' : ' Não consegui ler o título: preencha à mão.';
  if (r === 'bloqueado') {
    avisoLink('⚠️ Este vídeo não permite tocar fora do YouTube. Escolha outro karaokê da mesma música.', 'destaque');
  } else if (r === 'ok') {
    avisoLink(`✅ Toca normalmente. Confira o título e o artista e complete o resto.${semTitulo}`);
  } else {
    avisoLink(`Não deu para testar agora. Se não tocar no palco, troque por outro vídeo.${semTitulo}`);
  }
}

$('#btn-trocar-campos').addEventListener('click', () => {
  const t = $('#mus-titulo').value;
  $('#mus-titulo').value = $('#mus-artista').value;
  $('#mus-artista').value = t;
});

$('#mus-link').addEventListener('change', lerLink);
$('#mus-link').addEventListener('paste', () => setTimeout(lerLink, 50));

$('#form-musica').addEventListener('submit', (e) => {
  e.preventDefault();
  const youtubeId = S.extrairYoutubeId($('#mus-link').value);
  if (!youtubeId) {
    alert('Não reconheci esse link do YouTube.');
    return;
  }
  estado.catalogo.push({
    id: S.novoId(),
    youtubeId,
    titulo: $('#mus-titulo').value.trim(),
    artista: $('#mus-artista').value.trim(),
    genero: $('#mus-genero').value.trim().toLowerCase(),
    decada: $('#mus-decada').value.trim(),
    idioma: $('#mus-idioma').value,
    energia: $('#mus-energia').value,
    letra: $('#mus-letra').value.trim(),
  });
  e.target.reset();
  $('#mus-energia').value = 'média';
  ultimoLinkLido = '';
  avisoLink('');
  $('#btn-trocar-campos').hidden = true;
  salvarERender();
  $('#mus-link').focus();
});

$('#busca-catalogo').addEventListener('input', renderCatalogo);

$('#btn-exportar').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(estado.catalogo, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'catalogo-videoke.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

// Põe no catálogo as músicas de uma lista, sem repetir as que já estão.
// Devolve quantas entraram.
function importarLista(lista) {
  const existentes = new Set(estado.catalogo.map((m) => m.youtubeId));
  let novos = 0;
  for (const m of lista) {
    const youtubeId = S.extrairYoutubeId(m.youtubeId || m.link || '');
    if (!youtubeId || !m.titulo || existentes.has(youtubeId)) continue;
    estado.catalogo.push({ ...m, id: S.novoId(), youtubeId });
    existentes.add(youtubeId);
    novos++;
  }
  salvarERender();
  return novos;
}

$('#arquivo-importar').addEventListener('change', async (e) => {
  const arq = e.target.files[0];
  if (!arq) return;
  try {
    alert(`${importarLista(JSON.parse(await arq.text()))} música(s) importada(s).`);
  } catch {
    alert('Arquivo inválido.');
  }
  e.target.value = '';
});

// Confere o catálogo inteiro: vídeo que saiu do ar ou que o dono bloqueou.
$('#btn-conferir').addEventListener('click', async () => {
  const botao = $('#btn-conferir');
  const aviso = $('#resultado-conferencia');
  if (!estado.catalogo.length) {
    alert('O catálogo está vazio.');
    return;
  }
  botao.disabled = true;
  aviso.hidden = false;
  aviso.textContent = 'Conferindo…';
  const resultados = await conferirLista(estado.catalogo, {
    aoAndar: (feitas, total) => (aviso.textContent = `Conferindo ${feitas} de ${total}…`),
  });
  const hoje = new Date().toISOString().slice(0, 10);
  const porId = new Map(resultados.map((r) => [r.youtubeId, r.estado]));
  for (const m of estado.catalogo) {
    const r = porId.get(m.youtubeId);
    if (!r || r === 'indefinido') continue; // sem resposta clara, não mexe no que já estava
    m.estadoVideo = r;
    m.conferidaEm = hoje;
  }
  salvarERender();
  const ruins = musicasComProblema();
  const naoDeu = resultados.filter((r) => r.estado === 'indefinido').length;
  aviso.textContent = ruins.length
    ? `${ruins.length} de ${estado.catalogo.length} música(s) com problema, marcadas na lista.` +
      (naoDeu ? ` ${naoDeu} não deram resposta e ficaram como estavam.` : '')
    : `Tudo certo: as ${estado.catalogo.length} músicas tocam normalmente.` +
      (naoDeu ? ` (${naoDeu} não deram resposta.)` : '');
  botao.disabled = false;
});

$('#btn-tirar-quebradas').addEventListener('click', () => {
  const ruins = musicasComProblema();
  if (!ruins.length) return;
  if (!confirm(`Tirar ${ruins.length} música(s) com problema do catálogo?`)) return;
  const fora = new Set(ruins.map((m) => m.id));
  estado.catalogo = estado.catalogo.filter((m) => !fora.has(m.id));
  estado.fila = estado.fila.filter((f) => !fora.has(f.musicaId));
  salvarERender();
  $('#resultado-conferencia').textContent = `${ruins.length} música(s) tirada(s) do catálogo.`;
});

// Catálogo que vem junto com o app, para a TV não começar vazia.
$('#btn-catalogo-pronto').addEventListener('click', async () => {
  const botao = $('#btn-catalogo-pronto');
  botao.disabled = true;
  try {
    const r = await fetch('catalogo-videoke.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('sem catálogo');
    const novos = importarLista(await r.json());
    alert(novos ? `${novos} música(s) carregada(s).` : 'Essas músicas já estavam no catálogo.');
  } catch {
    alert('Não consegui carregar o catálogo que vem com o app.');
  }
  botao.disabled = false;
});

// ---------- Participantes ----------
$('#part-tipo').addEventListener('change', () => {
  $('#part-membros').hidden = $('#part-tipo').value !== 'grupo';
});

$('#form-participante').addEventListener('submit', (e) => {
  e.preventDefault();
  const tipo = $('#part-tipo').value;
  estado.competidores.push({
    id: S.novoId(),
    nome: $('#part-nome').value.trim(),
    tipo,
    membros:
      tipo === 'grupo'
        ? $('#part-membros').value.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
  });
  $('#part-nome').value = '';
  $('#part-membros').value = '';
  salvarERender();
  $('#part-nome').focus();
});

// ---------- Fila ----------
$('#form-fila').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('#fila-musica').value) return;
  S.adicionarNaFila(estado, $('#fila-musica').value, $('#fila-cantor').value || null);
  $('#fila-musica').value = '';
  salvarERender();
});

$('#btn-nao-lembro').addEventListener('click', () => {
  $('#painel-pistas').hidden = !$('#painel-pistas').hidden;
  renderPistas();
});
['#pista-genero', '#pista-decada', '#pista-idioma', '#pista-energia'].forEach((s) =>
  $(s).addEventListener('change', renderPistas),
);
['#pista-artista', '#pista-palavras'].forEach((s) => $(s).addEventListener('input', renderPistas));

// ---------- Cliques em listas ----------
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.fila) {
    S.adicionarNaFila(estado, d.fila, null);
  } else if (d.filaPista) {
    S.adicionarNaFila(estado, d.filaPista, $('#fila-cantor').value || null);
  } else if (d.delMusica) {
    if (!confirm('Remover esta música do catálogo?')) return;
    estado.catalogo = estado.catalogo.filter((m) => m.id !== d.delMusica);
    estado.fila = estado.fila.filter((f) => f.musicaId !== d.delMusica);
  } else if (d.delPart) {
    if (!confirm('Remover este participante?')) return;
    estado.competidores = estado.competidores.filter((c) => c.id !== d.delPart);
  } else if (d.mover) {
    S.moverNaFila(estado, d.mover, Number(d.delta));
  } else if (d.tirar) {
    S.removerDaFila(estado, d.tirar);
  } else {
    return;
  }
  salvarERender();
});

// ---------- Disputa ----------
$('#form-disputa').addEventListener('submit', (e) => {
  e.preventDefault();
  const ids = [...document.querySelectorAll('#disputa-competidores input:checked')].map((i) => i.value);
  if (ids.length < 2) {
    alert('Escolha pelo menos dois participantes.');
    return;
  }
  S.iniciarDisputa(estado, $('#disputa-nome').value.trim(), ids);
  $('#aviso-sistema').textContent = '';
  salvarERender();
});

$('#busca-escolha').addEventListener('input', renderOpcoesEscolha);

$('#form-escolha').addEventListener('submit', (e) => {
  e.preventDefault();
  const quem = e.target.dataset.competidor;
  const ids = [...document.querySelectorAll('#opcoes-escolha input:checked')].map((i) => i.value);
  if (!quem) return;
  if (!ids.length) {
    alert('Marque pelo menos uma música.');
    return;
  }
  const sistema = S.registrarEscolhas(estado, quem, ids);
  $('#aviso-sistema').textContent = sistema
    ? `O sistema escolheu para ${nomeCompetidor(quem)}: ${nomeMusica(sistema.id)}`
    : 'O catálogo acabou: o sistema não tinha mais música nova para escolher.';
  $('#busca-escolha').value = '';
  document.querySelectorAll('#opcoes-escolha input:checked').forEach((i) => (i.checked = false));
  salvarERender();
});

$('#btn-encerrar-disputa').addEventListener('click', () => {
  if (!confirm('Encerrar a disputa? O placar final continua no histórico.')) return;
  const linhas = S.placar(estado);
  const vencedor = linhas[0] && linhas[0].musicas ? nomeCompetidor(linhas[0].competidorId) : null;
  S.encerrarDisputa(estado);
  salvarERender();
  if (vencedor) alert(`🏆 Vencedor: ${vencedor}!`);
});

// ---------- Palco / YouTube ----------
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('player', {
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onStateChange: (ev) => {
        if (!tocando) return;
        if (ev.data === YT.PlayerState.ENDED) encerrarMusica(true);
        else if (ev.data === YT.PlayerState.PAUSED) mic.pausar();
        else if (ev.data === YT.PlayerState.PLAYING) mic.continuar();
      },
      onError: () => {
        alert('Este vídeo não pode ser tocado aqui (o dono pode ter bloqueado vídeos incorporados). Pulando.');
        encerrarMusica(false);
      },
    },
  });
};

function tocarProxima() {
  if (tocando) return;
  const item = S.tirarProximo(estado);
  if (!item) return;
  const m = S.musica(estado, item.musicaId);
  if (!m) {
    salvarERender();
    return tocarProxima();
  }
  tocando = item;
  S.salvar(estado);
  if (player && player.loadVideoById) player.loadVideoById(m.youtubeId);
  mic.iniciar();
  render();
}

function encerrarMusica(darNota) {
  if (!tocando) return;
  const item = tocando;
  tocando = null;
  if (player && player.stopVideo) player.stopVideo();
  const resultado = mic.parar();
  if (!darNota) {
    render();
    return;
  }
  mostrarNota(item, resultado);
}

function mostrarNota(item, resultado) {
  const quem = nomeCompetidor(item.competidorId);
  $('#nota-quem').textContent = `${quem ? quem + ' · ' : ''}${nomeMusica(item.musicaId)}`;
  const manual = !resultado;
  $('#nota-manual').hidden = !manual;
  $('#nota-valor').hidden = manual;
  if (resultado) {
    animarNota(resultado.nota);
    $('#nota-detalhes').innerHTML = resultado.nota
      ? `Presença ${Math.round(resultado.presenca * 100)}% · Afinação ${Math.round(resultado.afinacao * 100)}% · Firmeza ${Math.round(resultado.estabilidade * 100)}%`
      : 'Não ouvi ninguém cantando 🤫';
  } else {
    $('#nota-detalhes').textContent = '';
  }
  $('#tela-nota').hidden = false;
  $('#btn-nota-ok').focus();
  $('#btn-nota-ok').onclick = () => {
    const nota = resultado ? resultado.nota : Math.max(0, Math.min(100, Number($('#nota-manual-valor').value) || 0));
    S.registrarNota(estado, item, nota);
    $('#tela-nota').hidden = true;
    salvarERender();
  };
}

function animarNota(final) {
  const el = $('#nota-valor');
  let n = 0;
  const t = setInterval(() => {
    n = Math.min(final, n + Math.max(1, Math.round(final / 40)));
    el.textContent = n;
    if (n >= final) clearInterval(t);
  }, 40);
}

$('#btn-tocar').addEventListener('click', tocarProxima);
$('#btn-encerrar').addEventListener('click', () => encerrarMusica(true));
$('#btn-pular').addEventListener('click', () => encerrarMusica(false));
$('#btn-mic').addEventListener('click', async () => {
  if (mic.fontes.has('local')) return;
  try {
    $('#btn-mic').textContent = '🎙️ Medindo o silêncio…';
    await mic.ligar();
  } catch (err) {
    alert('Não consegui ligar o microfone. Sem ele, a nota é dada pelos jurados.\n\n' + err.message);
  }
  render();
});

setInterval(() => {
  $('#medidor-nivel').style.width = mic.ligado ? `${Math.round(mic.nivelAgora() * 100)}%` : '0%';
}, 100);

// ---------- Celular como microfone ----------
const celulares = new Map(); // id -> nome
let sala = null;

// Manda para os celulares a fila como ela está agora.
function avisarCelularesDaFila() {
  sala?.avisarFila({
    tamanho: estado.fila.length,
    proximas: estado.fila.slice(0, 5).map((f) => ({
      titulo: nomeMusica(f.musicaId),
      cantor: f.competidorId ? nomeCompetidor(f.competidorId) : '',
    })),
  });
}

function iniciarSala() {
  if (!window.Peer) {
    $('#estado-sala').textContent = 'indisponível (sem conexão com a internet?)';
    return;
  }
  sala = abrirSala({
    aoReceberVoz: async (id, stream, nome) => {
      celulares.set(id, nome);
      render();
      await mic.adicionarFonte(id, stream, { tocar: true });
      if (tocando) mic.continuar();
    },
    aoPerderVoz: (id) => {
      if (!celulares.has(id)) return;
      celulares.delete(id);
      mic.removerFonte(id);
      render();
    },
    catalogoParaCelular: () =>
      estado.catalogo.map((m) => ({ id: m.id, titulo: m.titulo, artista: m.artista, genero: m.genero })),
    aoPedirMusica: ({ nome, musicaId }) => {
      const m = S.musica(estado, musicaId);
      if (!m) return { erro: 'Essa música não está mais no catálogo da TV.' };
      const quem = (nome || '').trim();
      let competidorId = null;
      if (quem) {
        const achado = estado.competidores.find(
          (c) => c.nome.toLowerCase() === quem.toLowerCase() && c.tipo === 'pessoa',
        );
        if (achado) competidorId = achado.id;
        else {
          const novo = { id: S.novoId(), nome: quem, tipo: 'pessoa', membros: [] };
          estado.competidores.push(novo);
          competidorId = novo.id;
        }
      }
      S.adicionarNaFila(estado, musicaId, competidorId, 'escolha');
      salvarERender();
      return { ok: true, titulo: m.titulo, posicao: estado.fila.length };
    },
    aoMudarEstado: (st, codigo) => {
      $('#codigo-sala').textContent = codigo;
      $('#estado-sala').textContent =
        st === 'pronta' ? 'pronta para receber celulares' : st === 'erro' ? 'sem conexão, tentando de novo…' : 'conectando…';
      desenharQr(codigo);
    },
  });
}

function desenharQr(codigo) {
  const link = linkDoCelular(codigo);
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#link-celular').textContent = link;
}

$('#btn-celular').addEventListener('click', () => {
  $('#tela-celular').hidden = false;
  $('#btn-fechar-celular').focus();
});
$('#btn-fechar-celular').addEventListener('click', () => {
  $('#tela-celular').hidden = true;
  mic.ctx?.resume();
});
$('#volume-voz').addEventListener('input', (e) => mic.definirVolumeVoz(Number(e.target.value)));

iniciarSala();
render();
