// Estado do app, guardado no navegador (localStorage).
import { escolherParecida } from './similarity.js';

const CHAVE = 'videoke:v1';

export function novoId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function estadoVazio() {
  return {
    catalogo: [], // { id, titulo, artista, youtubeId, genero, decada, idioma, energia }
    competidores: [], // { id, nome, tipo: 'pessoa' | 'grupo', membros: [] }
    fila: [], // { id, musicaId, competidorId|null, origem: 'escolha' | 'sistema' }
    historico: [], // { musicaId, competidorId|null, nota, disputaId|null, data }
    disputa: null, // { id, nome, competidoresIds, rodada, escolhasRodada: { [competidorId]: [musicaId] }, ultimasEscolhas: [musicaId] }
  };
}

export function carregar(storage = globalThis.localStorage) {
  try {
    const bruto = storage?.getItem(CHAVE);
    if (!bruto) return estadoVazio();
    return { ...estadoVazio(), ...JSON.parse(bruto) };
  } catch {
    return estadoVazio();
  }
}

export function salvar(estado, storage = globalThis.localStorage) {
  storage?.setItem(CHAVE, JSON.stringify(estado));
}

// Aceita links do YouTube em vários formatos ou o código direto.
export function extrairYoutubeId(texto) {
  const t = (texto || '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m =
    t.match(/[?&]v=([\w-]{11})/) ||
    t.match(/youtu\.be\/([\w-]{11})/) ||
    t.match(/youtube\.com\/(?:embed|shorts|live)\/([\w-]{11})/);
  return m ? m[1] : null;
}

export function musica(estado, id) {
  return estado.catalogo.find((m) => m.id === id);
}

export function competidor(estado, id) {
  return estado.competidores.find((c) => c.id === id);
}

// ---------- Fila ----------

export function adicionarNaFila(estado, musicaId, competidorId = null, origem = 'escolha') {
  const item = { id: novoId(), musicaId, competidorId, origem };
  estado.fila.push(item);
  return item;
}

export function moverNaFila(estado, itemId, delta) {
  const i = estado.fila.findIndex((f) => f.id === itemId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= estado.fila.length) return;
  const [item] = estado.fila.splice(i, 1);
  estado.fila.splice(j, 0, item);
}

export function removerDaFila(estado, itemId) {
  estado.fila = estado.fila.filter((f) => f.id !== itemId);
}

export function tirarProximo(estado) {
  return estado.fila.shift() || null;
}

export function registrarNota(estado, item, nota) {
  estado.historico.push({
    musicaId: item.musicaId,
    competidorId: item.competidorId,
    nota,
    disputaId: estado.disputa && item.competidorId ? estado.disputa.id : null,
    data: new Date().toISOString(),
  });
}

// ---------- Disputa ----------

export function iniciarDisputa(estado, nome, competidoresIds) {
  estado.disputa = {
    id: novoId(),
    nome: nome || 'Disputa',
    competidoresIds: [...competidoresIds],
    rodada: 1,
    escolhasRodada: {},
    ultimasEscolhas: [],
  };
  return estado.disputa;
}

export function encerrarDisputa(estado) {
  estado.disputa = null;
}

// Músicas já usadas na disputa (cantadas ou na fila), para o sistema não repetir.
function usadasNaDisputa(estado) {
  const d = estado.disputa;
  const ids = new Set(estado.fila.map((f) => f.musicaId));
  for (const h of estado.historico) if (h.disputaId === d.id) ids.add(h.musicaId);
  return [...ids];
}

// O competidor escolhe as músicas dele. O sistema acrescenta uma música
// parecida com as que o competidor anterior escolheu.
// Devolve a música escolhida pelo sistema (ou null se o catálogo acabou).
export function registrarEscolhas(estado, competidorId, musicaIds, aleatorio = Math.random) {
  const d = estado.disputa;
  if (!d) throw new Error('Nenhuma disputa em andamento');
  const referencias = d.ultimasEscolhas.map((id) => musica(estado, id)).filter(Boolean);

  for (const id of musicaIds) adicionarNaFila(estado, id, competidorId, 'escolha');
  const usadas = usadasNaDisputa(estado);
  const sistema = escolherParecida(estado.catalogo, referencias, usadas, aleatorio);
  if (sistema) adicionarNaFila(estado, sistema.id, competidorId, 'sistema');

  d.escolhasRodada[competidorId] = [...musicaIds];
  d.ultimasEscolhas = [...musicaIds];
  if (d.competidoresIds.every((c) => d.escolhasRodada[c])) {
    d.rodada += 1;
    d.escolhasRodada = {};
  }
  return sistema;
}

// Próximo competidor que ainda não escolheu nesta rodada.
export function proximoAEscolher(estado) {
  const d = estado.disputa;
  if (!d) return null;
  return d.competidoresIds.find((c) => !d.escolhasRodada[c]) || null;
}

// Placar: média das notas de cada competidor na disputa atual.
export function placar(estado) {
  const d = estado.disputa;
  if (!d) return [];
  const linhas = d.competidoresIds.map((id) => {
    const notas = estado.historico.filter((h) => h.disputaId === d.id && h.competidorId === id).map((h) => h.nota);
    const total = notas.reduce((s, n) => s + n, 0);
    return {
      competidorId: id,
      musicas: notas.length,
      total,
      media: notas.length ? total / notas.length : 0,
    };
  });
  return linhas.sort((a, b) => b.media - a.media || b.total - a.total);
}
