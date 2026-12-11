// Nota da música pelo microfone.
//
// Como o vídeo do YouTube não traz a melodia original, a nota não compara
// com o cantor original. Ela mede três coisas na voz de quem canta:
//   - presença: quanto tempo a pessoa cantou durante a música;
//   - afinação: quanto as notas cantadas caem perto de notas musicais reais;
//   - estabilidade: se a voz segura a nota em vez de oscilar o tempo todo.

const SEMITONS_A4 = 69;

// Raiz do valor quadrático médio (volume) de um trecho de áudio.
export function volume(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// Detecta a frequência fundamental (Hz) por autocorrelação.
// Devolve null se não achar um tom claro na faixa da voz humana.
export function detectarTom(buf, sampleRate, minHz = 70, maxHz = 1100) {
  const n = buf.length;
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.floor(sampleRate / minHz), n - 1);
  let energia = 0;
  for (let i = 0; i < n; i++) energia += buf[i] * buf[i];
  if (energia === 0) return null;

  const corr = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1 && lag < n; lag++) {
    let s = 0;
    for (let i = 0; i < n - lag; i++) s += buf[i] * buf[i + lag];
    corr[lag] = s / energia;
  }
  // primeiro pico forte, para não cair em múltiplos da frequência
  let melhorVal = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (corr[lag] > melhorVal) melhorVal = corr[lag];
  }
  if (melhorVal < 0.5) return null;
  let lag = -1;
  for (let l = minLag + 1; l < maxLag; l++) {
    if (corr[l] >= 0.9 * melhorVal && corr[l] >= corr[l - 1] && corr[l] >= corr[l + 1]) {
      lag = l;
      break;
    }
  }
  if (lag < 0) return null;
  // interpolação parabólica para refinar o pico
  const a = corr[lag - 1];
  const b = corr[lag];
  const c = corr[lag + 1];
  const denom = a - 2 * b + c;
  const ajuste = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
  return sampleRate / (lag + ajuste);
}

// Distância em cents (0 a 50) até a nota musical mais próxima.
export function centsDaNota(hz) {
  const semitom = 12 * Math.log2(hz / 440) + SEMITONS_A4;
  return Math.abs(semitom - Math.round(semitom)) * 100;
}

// Recebe a lista de amostras coletadas durante a música:
//   [{ cantando: bool, hz: number|null }]
// e devolve { nota, presenca, afinacao, estabilidade } com nota de 0 a 100.
export function calcularNota(amostras) {
  if (!amostras.length) return { nota: 0, presenca: 0, afinacao: 0, estabilidade: 0 };
  const cantando = amostras.filter((a) => a.cantando);
  // cantar uns 60% do tempo já é presença total (a música tem partes instrumentais)
  const presenca = Math.min(1, cantando.length / amostras.length / 0.6);

  const comTom = cantando.filter((a) => a.hz);
  let afinacao = 0;
  let estabilidade = 0;
  if (comTom.length) {
    const desvioMedio = comTom.reduce((s, a) => s + centsDaNota(a.hz), 0) / comTom.length;
    // desvio aleatório dá ~25 cents em média; 10 cents ou menos é muito afinado
    afinacao = Math.max(0, Math.min(1, (25 - desvioMedio) / 15));

    let estaveis = 0;
    let pares = 0;
    for (let i = 1; i < amostras.length; i++) {
      const p = amostras[i - 1].hz;
      const q = amostras[i].hz;
      if (p && q) {
        pares++;
        if (Math.abs(12 * Math.log2(q / p)) < 0.5) estaveis++;
      }
    }
    estabilidade = pares ? estaveis / pares : 0;
  }

  if (cantando.length === 0) return { nota: 0, presenca: 0, afinacao: 0, estabilidade: 0 };
  const bruto = 0.45 * presenca + 0.35 * afinacao + 0.2 * estabilidade;
  // quem cantou leva pelo menos 40; o resto depende do desempenho
  const nota = Math.round(40 + 60 * bruto);
  return { nota, presenca, afinacao, estabilidade };
}

// Escuta as vozes durante a música. Junta várias fontes num só "ouvido":
// o microfone do próprio computador e/ou celulares conectados.
// A voz dos celulares também pode sair na caixa de som da TV.
export class Microfone {
  constructor() {
    this.amostras = [];
    this.ativo = false;
    this.ruido = 0.01;
    this.fontes = new Map(); // id -> { no, elemento }
    this.volumeVoz = 0.8;
  }

  _preparar() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.mistura = this.ctx.createGain();
    this.analisador = this.ctx.createAnalyser();
    this.analisador.fftSize = 2048;
    this.mistura.connect(this.analisador);
    this.saidaVoz = this.ctx.createGain();
    this.saidaVoz.gain.value = this.volumeVoz;
    this.saidaVoz.connect(this.ctx.destination);
    this.buf = new Float32Array(this.analisador.fftSize);
  }

  // Microfone ligado direto no computador da TV.
  async ligar() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    await this.adicionarFonte('local', stream, { tocar: false });
  }

  // Voz que chega de um celular (ou outra fonte). Se `tocar`, sai na caixa da TV.
  async adicionarFonte(id, stream, { tocar = true } = {}) {
    this._preparar();
    this.removerFonte(id);
    // O Chrome só entrega o áudio de uma conexão remota ao Web Audio
    // se o stream estiver ligado a um elemento de áudio (mudo).
    const elemento = new Audio();
    elemento.muted = true;
    elemento.srcObject = stream;
    elemento.play().catch(() => {});
    const no = this.ctx.createMediaStreamSource(stream);
    no.connect(this.mistura);
    if (tocar) no.connect(this.saidaVoz);
    this.fontes.set(id, { no, elemento });
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    await this._medirRuido();
  }

  removerFonte(id) {
    const f = this.fontes.get(id);
    if (!f) return;
    f.no.disconnect();
    f.elemento.srcObject = null;
    this.fontes.delete(id);
  }

  definirVolumeVoz(v) {
    this.volumeVoz = v;
    if (this.saidaVoz) this.saidaVoz.gain.value = v;
  }

  // mede o ruído do ambiente por 1 segundo
  async _medirRuido() {
    const medidas = [];
    await new Promise((ok) => {
      const t = setInterval(() => {
        this.analisador.getFloatTimeDomainData(this.buf);
        medidas.push(volume(this.buf));
        if (medidas.length >= 20) {
          clearInterval(t);
          ok();
        }
      }, 50);
    });
    medidas.sort((a, b) => a - b);
    this.ruido = Math.max(0.01, medidas[Math.floor(medidas.length / 2)]);
  }

  // nível ao vivo de 0 a 1, para o medidor na tela
  nivelAgora() {
    if (!this.ligado) return 0;
    this.analisador.getFloatTimeDomainData(this.buf);
    return Math.min(1, volume(this.buf) / (this.ruido * 10));
  }

  iniciar() {
    clearInterval(this.timer);
    this.amostras = [];
    this.ativo = true;
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.timer = setInterval(() => {
      if (!this.ativo || !this.ligado) return;
      this.analisador.getFloatTimeDomainData(this.buf);
      const v = volume(this.buf);
      const cantando = v > this.ruido * 2.5;
      const hz = cantando ? detectarTom(this.buf, this.ctx.sampleRate) : null;
      this.amostras.push({ cantando, hz, v });
    }, 60);
  }

  pausar() {
    this.ativo = false;
  }

  continuar() {
    this.ativo = true;
  }

  // Devolve a nota, ou null se nenhuma fonte de voz estava ligada.
  parar() {
    this.ativo = false;
    clearInterval(this.timer);
    if (!this.amostras.length) return null;
    return calcularNota(this.amostras);
  }

  get ligado() {
    return this.fontes.size > 0;
  }

  get quantos() {
    return this.fontes.size;
  }
}
