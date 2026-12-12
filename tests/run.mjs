// Testes das partes sem navegador. Rode com: node tests/run.mjs
import assert from 'node:assert/strict';
import { similaridade, escolherParecida } from '../js/similarity.js';
import { buscarPorPistas } from '../js/finder.js';
import { detectarTom, centsDaNota, calcularNota } from '../js/scoring.js';
import * as S from '../js/store.js';
import { abrirSala } from '../js/conexao.js';
import { limparTitulo, separarPartes, abrirBusca, dadosDoVideo, conferirLista, sumiuDoYoutube } from '../js/youtube.js';

let ok = 0;
// Guarda os testes e roda um de cada vez no fim, para esperar os assíncronos.
const aRodar = [];
function teste(nome, fn) {
  aRodar.push([nome, fn]);
}

async function rodarTudo() {
  for (const [nome, fn] of aRodar) {
    try {
      await fn();
      ok++;
      console.log('✓', nome);
    } catch (e) {
      console.error('✗', nome, '\n ', e.message);
      process.exitCode = 1;
    }
  }
}

const cat = [
  { id: 'a', titulo: 'Estrada da Saudade', artista: 'Dupla A', genero: 'sertanejo', decada: '1990', idioma: 'português', energia: 'calma' },
  { id: 'b', titulo: 'Coração de Viola', artista: 'Dupla B', genero: 'sertanejo', decada: '1990', idioma: 'português', energia: 'calma' },
  { id: 'c', titulo: 'Noite Elétrica', artista: 'Banda C', genero: 'rock', decada: '1980', idioma: 'inglês', energia: 'agitada' },
  { id: 'd', titulo: 'Sol de Verão', artista: 'Cantora D', genero: 'axé', decada: '1980', idioma: 'português', energia: 'agitada' },
  { id: 'e', titulo: 'Volta pra Mim', artista: 'Dupla A', genero: 'sertanejo', decada: '2000', idioma: 'português', energia: 'média' },
];

teste('similaridade: iguais = 1, diferentes = baixo', () => {
  assert.equal(similaridade(cat[0], cat[0]), 1);
  assert.ok(similaridade(cat[0], cat[1]) > similaridade(cat[0], cat[2]));
  assert.ok(similaridade(cat[0], cat[2]) < 0.2); // só a década vizinha conta meio ponto
});

teste('escolherParecida pega a mais parecida e não repete', () => {
  const m = escolherParecida(cat, [cat[0]], ['a'], () => 0); // b e e empatam; pega a primeira
  assert.equal(m.id, 'b');
  const m2 = escolherParecida(cat, [cat[0]], ['a', 'b']);
  assert.equal(m2.id, 'e');
  assert.equal(escolherParecida(cat, [], cat.map((c) => c.id)), null);
});

teste('buscarPorPistas filtra por estilo e palavras sem acento', () => {
  const r = buscarPorPistas(cat, { genero: 'sertanejo', palavras: 'coracao' });
  assert.equal(r[0].id, 'b');
  assert.equal(r[0]._exata, true);
  const r2 = buscarPorPistas(cat, { artista: 'dupla a' });
  assert.deepEqual(r2.filter((m) => m._exata).map((m) => m.id).sort(), ['a', 'e']);
});

teste('extrairYoutubeId entende vários formatos', () => {
  assert.equal(S.extrairYoutubeId('https://www.youtube.com/watch?v=abcdefghijk&t=3'), 'abcdefghijk');
  assert.equal(S.extrairYoutubeId('https://youtu.be/abcdefghijk'), 'abcdefghijk');
  assert.equal(S.extrairYoutubeId('https://youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
  assert.equal(S.extrairYoutubeId('abc'), null);
});

teste('disputa: sistema escolhe música parecida com a do competidor anterior', () => {
  const e = S.estadoVazio();
  e.catalogo = cat;
  e.competidores = [
    { id: 'g1', nome: 'Grupo 1', tipo: 'grupo', membros: [] },
    { id: 'p1', nome: 'Ana', tipo: 'pessoa', membros: [] },
  ];
  S.iniciarDisputa(e, 'Teste', ['g1', 'p1']);
  assert.equal(S.proximoAEscolher(e), 'g1');
  S.registrarEscolhas(e, 'g1', ['c'], () => 0.99);
  assert.equal(S.proximoAEscolher(e), 'p1');
  const sis = S.registrarEscolhas(e, 'p1', ['a'], () => 0);
  // anterior escolheu rock/1980/inglês/agitada -> a mais parecida que sobrou é axé/1980/agitada (d)
  assert.equal(sis.id, 'd');
  assert.equal(e.fila.filter((f) => f.competidorId === 'p1').length, 2);
  assert.equal(e.disputa.rodada, 2);
});

teste('placar ordena pela média', () => {
  const e = S.estadoVazio();
  e.catalogo = cat;
  S.iniciarDisputa(e, 'X', ['g1', 'p1']);
  S.registrarNota(e, { musicaId: 'a', competidorId: 'g1' }, 70);
  S.registrarNota(e, { musicaId: 'b', competidorId: 'p1' }, 90);
  S.registrarNota(e, { musicaId: 'c', competidorId: 'g1' }, 80);
  const p = S.placar(e);
  assert.equal(p[0].competidorId, 'p1');
  assert.equal(p[1].media, 75);
});

teste('detectarTom acha 220 Hz numa senoide', () => {
  const sr = 44100;
  const buf = new Float32Array(2048);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.5;
  const hz = detectarTom(buf, sr);
  assert.ok(Math.abs(hz - 220) < 2, `deu ${hz}`);
});

teste('centsDaNota: lá 440 está afinado', () => {
  assert.ok(centsDaNota(440) < 0.01);
  assert.ok(Math.abs(centsDaNota(440 * 2 ** (0.5 / 12)) - 50) < 0.01);
});

teste('calcularNota: afinado ganha de desafinado; silêncio dá 0', () => {
  const afinado = Array.from({ length: 100 }, () => ({ cantando: true, hz: 440 }));
  const desafinado = Array.from({ length: 100 }, (_, i) => ({ cantando: true, hz: 440 * 2 ** ((i % 7) * 0.07) }));
  const a = calcularNota(afinado).nota;
  const d = calcularNota(desafinado).nota;
  assert.ok(a > d, `${a} <= ${d}`);
  assert.equal(a, 100);
  assert.equal(calcularNota([{ cantando: false, hz: null }]).nota, 0);
});

teste('limparTitulo tira as marcas de karaokê', () => {
  assert.equal(limparTitulo('Pais e Filhos - Legião Urbana (Karaokê Version)'), 'Pais e Filhos - Legião Urbana');
  assert.equal(limparTitulo('⭐ Te Esperando - Luan Santana (Karaokê Version) (Cover)'), 'Te Esperando - Luan Santana');
  assert.equal(limparTitulo('SEJA EX - HENRIQUE & JULIANO | KARAOKÊ SEM VOCAL / PLAYBACK COM LETRA'), 'SEJA EX - HENRIQUE & JULIANO');
});

teste('separarPartes divide música e artista', () => {
  assert.deepEqual(separarPartes('Evidências - Chitãozinho e Xororó (Karaokê Version)'), {
    titulo: 'Evidências',
    artista: 'Chitãozinho e Xororó',
  });
  assert.deepEqual(separarPartes('Sozinho'), { titulo: 'Sozinho', artista: '' });
});

teste('abrirBusca monta a busca de karaokê e ignora termo vazio', () => {
  let aberto = null;
  const u = abrirBusca('Legião Urbana', (x) => (aberto = x));
  assert.ok(u.includes('search_query='));
  assert.ok(decodeURIComponent(u).replace(/\+/g, ' ').includes('karaokê Legião Urbana'));
  assert.equal(aberto, u);
  assert.equal(abrirBusca('   ', () => assert.fail('não devia abrir')), null);
});

teste('dadosDoVideo lê título e artista do oEmbed', async () => {
  const falso = async () => ({ ok: true, json: async () => ({ title: 'Será - Legião Urbana / VERSÃO KARAOKÊ', author_name: 'Canal X' }) });
  const d = await dadosDoVideo('abcdefghijk', falso);
  assert.equal(d.titulo, 'Será');
  assert.equal(d.artista, 'Legião Urbana');
  assert.equal(d.canal, 'Canal X');
});

teste('abrirSala manda o catálogo e põe o pedido do celular na fila', () => {
  class PeerFalso {
    constructor() {
      this.h = {};
      PeerFalso.ultimo = this;
    }
    on(ev, fn) {
      (this.h[ev] ||= []).push(fn);
    }
    emitir(ev, ...a) {
      (this.h[ev] || []).forEach((f) => f(...a));
    }
    destroy() {
      this.destruido = true;
    }
  }
  const guardados = {};
  globalThis.window = { Peer: PeerFalso };
  globalThis.location = { search: '' };
  globalThis.localStorage = { getItem: (k) => guardados[k] ?? null, setItem: (k, v) => (guardados[k] = v) };

  const pedidos = [];
  const sala = abrirSala({
    catalogoParaCelular: () => [{ id: 'm1', titulo: 'Será', artista: 'Legião Urbana' }],
    aoPedirMusica: (p) => {
      pedidos.push(p);
      return { ok: true, titulo: 'Será', posicao: 3 };
    },
  });

  const conn = {
    h: {},
    enviadas: [],
    on(ev, fn) {
      (this.h[ev] ||= []).push(fn);
    },
    emitir(ev, ...a) {
      (this.h[ev] || []).forEach((f) => f(...a));
    },
    send(m) {
      this.enviadas.push(m);
    },
  };
  PeerFalso.ultimo.emitir('connection', conn);
  conn.emitir('open');
  assert.equal(conn.enviadas[0].tipo, 'catalogo');
  assert.equal(conn.enviadas[0].musicas[0].titulo, 'Será');

  conn.emitir('data', { tipo: 'pedido', nome: 'Ana', musicaId: 'm1' });
  assert.deepEqual(pedidos, [{ tipo: 'pedido', nome: 'Ana', musicaId: 'm1' }]);
  assert.deepEqual(conn.enviadas[1], { tipo: 'resposta', ok: true, titulo: 'Será', posicao: 3 });

  conn.emitir('data', { tipo: 'outra coisa' });
  assert.equal(conn.enviadas.length, 2, 'mensagem desconhecida não deve responder');

  sala.avisarFila({ tamanho: 2, proximas: [] });
  assert.equal(conn.enviadas[2].tipo, 'fila');
  assert.equal(conn.enviadas[2].tamanho, 2);

  delete globalThis.window;
  delete globalThis.localStorage;
  delete globalThis.location;
});

teste('conferirLista testa todas as músicas, em paralelo, e conta o progresso', async () => {
  const musicas = Array.from({ length: 9 }, (_, i) => ({ youtubeId: `v${i}` }));
  let juntas = 0;
  let maximo = 0;
  const andou = [];
  const testar = async (id) => {
    juntas++;
    maximo = Math.max(maximo, juntas);
    await new Promise((r) => setTimeout(r, 5));
    juntas--;
    return id === 'v3' ? 'bloqueado' : id === 'v7' ? 'sumiu' : 'ok';
  };
  const r = await conferirLista(musicas, {
    simultaneos: 3,
    testar,
    sumiu: async () => false,
    aoAndar: (f, t) => andou.push([f, t]),
  });
  assert.equal(r.length, 9);
  assert.equal(r.filter((x) => x.estado === 'ok').length, 7);
  assert.equal(r.find((x) => x.youtubeId === 'v3').estado, 'bloqueado');
  assert.equal(r.find((x) => x.youtubeId === 'v7').estado, 'sumiu');
  assert.ok(maximo <= 3, `rodou ${maximo} ao mesmo tempo`);
  assert.ok(maximo > 1, 'devia rodar mais de uma ao mesmo tempo');
  assert.deepEqual(andou[andou.length - 1], [9, 9]);
});

teste('conferirLista separa vídeo que saiu do ar de vídeo bloqueado', async () => {
  const r = await conferirLista([{ youtubeId: 'a' }, { youtubeId: 'b' }], {
    testar: async () => 'bloqueado',
    sumiu: async (id) => id === 'a',
  });
  assert.equal(r.find((x) => x.youtubeId === 'a').estado, 'sumiu');
  assert.equal(r.find((x) => x.youtubeId === 'b').estado, 'bloqueado');
});

teste('sumiuDoYoutube: 404 e 400 somem, 401 existe mas bloqueia, erro de rede não acusa', async () => {
  assert.equal(await sumiuDoYoutube('x', async () => ({ status: 404 })), true);
  assert.equal(await sumiuDoYoutube('x', async () => ({ status: 400 })), true);
  assert.equal(await sumiuDoYoutube('x', async () => ({ status: 200 })), false);
  assert.equal(await sumiuDoYoutube('x', async () => ({ status: 401 })), false);
  assert.equal(
    await sumiuDoYoutube('x', async () => {
      throw new Error('sem rede');
    }),
    false,
  );
});

await rodarTudo();
console.log(`\n${ok} de ${aRodar.length} testes passaram`);
