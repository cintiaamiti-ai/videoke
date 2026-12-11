// Escolha de músicas parecidas.
// Uma música é parecida com outra quando divide gênero, década, artista,
// idioma e energia. Cada característica tem um peso.

export const PESOS = {
  genero: 3,
  decada: 2,
  artista: 2,
  idioma: 1,
  energia: 1,
};

function norm(v) {
  return (v ?? '').toString().trim().toLowerCase();
}

// Nota de 0 a 1 de quanto a música `a` se parece com a música `b`.
export function similaridade(a, b) {
  if (!a || !b) return 0;
  let total = 0;
  let max = 0;
  for (const [campo, peso] of Object.entries(PESOS)) {
    const va = norm(a[campo]);
    const vb = norm(b[campo]);
    if (!va || !vb) continue; // campo vazio não conta nem a favor nem contra
    max += peso;
    if (va === vb) {
      total += peso;
    } else if (campo === 'decada') {
      // décadas vizinhas valem metade
      const da = parseInt(va, 10);
      const db = parseInt(vb, 10);
      if (!Number.isNaN(da) && !Number.isNaN(db) && Math.abs(da - db) === 10) {
        total += peso / 2;
      }
    }
  }
  return max === 0 ? 0 : total / max;
}

// Média de similaridade de uma música com um conjunto de referências.
export function similaridadeMedia(musica, referencias) {
  if (!referencias.length) return 0;
  const soma = referencias.reduce((s, r) => s + similaridade(musica, r), 0);
  return soma / referencias.length;
}

// Escolhe a música do catálogo mais parecida com as `referencias`
// (as que o grupo anterior escolheu), sem repetir as já usadas.
// Em caso de empate, sorteia entre as empatadas.
export function escolherParecida(catalogo, referencias, usadasIds = [], aleatorio = Math.random) {
  const usadas = new Set(usadasIds);
  const candidatas = catalogo.filter((m) => !usadas.has(m.id));
  if (!candidatas.length) return null;
  if (!referencias.length) {
    return candidatas[Math.floor(aleatorio() * candidatas.length)];
  }
  let melhor = -1;
  let empatadas = [];
  for (const m of candidatas) {
    const s = similaridadeMedia(m, referencias);
    if (s > melhor + 1e-9) {
      melhor = s;
      empatadas = [m];
    } else if (Math.abs(s - melhor) <= 1e-9) {
      empatadas.push(m);
    }
  }
  return empatadas[Math.floor(aleatorio() * empatadas.length)];
}
