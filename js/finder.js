// "Não lembro a música": acha músicas do catálogo a partir de pistas.
// Pistas vazias são ignoradas. Músicas que batem com mais pistas vêm primeiro.

function norm(v) {
  return (v ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

// pistas: { genero, decada, artista, idioma, energia, palavras }
export function buscarPorPistas(catalogo, pistas) {
  const p = {
    genero: norm(pistas.genero),
    decada: norm(pistas.decada),
    artista: norm(pistas.artista),
    idioma: norm(pistas.idioma),
    energia: norm(pistas.energia),
    palavras: norm(pistas.palavras).split(/\s+/).filter((w) => w.length > 1),
  };
  const resultados = [];
  for (const m of catalogo) {
    let pontos = 0;
    let falhou = false;
    for (const campo of ['genero', 'decada', 'idioma', 'energia']) {
      if (!p[campo]) continue;
      if (norm(m[campo]) === p[campo]) pontos += 1;
      else falhou = true;
    }
    if (p.artista) {
      if (norm(m.artista).includes(p.artista)) pontos += 2;
      else falhou = true;
    }
    if (p.palavras.length) {
      const texto = norm(`${m.titulo} ${m.artista} ${m.letra || ''}`);
      const achou = p.palavras.filter((w) => texto.includes(w)).length;
      pontos += achou * 1.5;
      if (achou === 0) falhou = true;
    }
    // quem falhou em alguma pista ainda aparece, mas atrás, se bateu em alguma outra
    if (pontos > 0 || !temPista(p)) resultados.push({ musica: m, pontos, exata: !falhou });
  }
  return resultados
    .sort((a, b) => b.exata - a.exata || b.pontos - a.pontos || a.musica.titulo.localeCompare(b.musica.titulo))
    .map((r) => ({ ...r.musica, _exata: r.exata }));
}

function temPista(p) {
  return !!(p.genero || p.decada || p.artista || p.idioma || p.energia || p.palavras.length);
}

// Valores distintos de um campo no catálogo, para montar as perguntas.
export function opcoes(catalogo, campo) {
  return [...new Set(catalogo.map((m) => (m[campo] ?? '').toString().trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
}
