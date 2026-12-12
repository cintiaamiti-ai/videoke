// Conexão celular → TV.
// A TV fica numa "sala" com um código curto. O celular lê o QR code, abre
// a página do microfone e manda a voz direto para a TV (WebRTC, pela rede).
// O "aperto de mão" inicial passa pelo servidor gratuito do PeerJS.

const PREFIXO = 'videoke-sala-';
const CHAVE_SALA = 'videoke:sala';

export function gerarCodigo() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem letras que confundem
  let c = '';
  for (let i = 0; i < 6; i++) c += letras[Math.floor(Math.random() * letras.length)];
  return c;
}

export function idDaSala(codigo) {
  return PREFIXO + codigo.toUpperCase();
}

// Endereço que o celular abre. Funciona tanto no site quanto em teste local.
export function linkDoCelular(codigo, base = location.href) {
  const u = new URL('mic.html', base);
  u.search = '';
  u.hash = '';
  u.searchParams.set('sala', codigo);
  return u.toString();
}

// Opções do servidor de sinalização. Por padrão, o servidor público do PeerJS.
// Para testes, `?sinal=host:porta` aponta para um servidor local.
export function opcoesPeer(params = new URLSearchParams(location.search)) {
  const sinal = params.get('sinal');
  if (!sinal) return { debug: 1 };
  const [host, porta] = sinal.split(':');
  return { host, port: Number(porta) || 9000, path: '/', secure: false, debug: 1 };
}

// Abre a sala na TV. Chama `aoReceberVoz(id, stream, nome)` quando um celular
// conecta e `aoPerderVoz(id)` quando ele sai.
// `catalogoParaCelular()` devolve a lista de músicas que o celular pode pedir e
// `aoPedirMusica({ nome, musicaId })` põe o pedido na fila e devolve o resultado.
export function abrirSala({ aoReceberVoz, aoPerderVoz, aoMudarEstado, catalogoParaCelular, aoPedirMusica }) {
  let codigo = localStorage.getItem(CHAVE_SALA) || gerarCodigo();
  let peer;
  let tentativas = 0;
  const dados = new Set(); // conexões de dados abertas com os celulares

  function cuidarDosDados(conn) {
    dados.add(conn);
    conn.on('open', () => {
      try {
        conn.send({ tipo: 'catalogo', musicas: catalogoParaCelular?.() || [] });
      } catch {
        /* conexão caiu antes de mandar */
      }
    });
    conn.on('data', (msg) => {
      if (!msg || msg.tipo !== 'pedido') return;
      let r;
      try {
        r = aoPedirMusica?.(msg) || { erro: 'A TV não aceitou o pedido.' };
      } catch {
        r = { erro: 'A TV não conseguiu pôr na fila.' };
      }
      conn.send({ tipo: 'resposta', ...r });
    });
    const sair = () => dados.delete(conn);
    conn.on('close', sair);
    conn.on('error', sair);
  }

  function conectar() {
    aoMudarEstado?.('conectando', codigo);
    peer = new window.Peer(idDaSala(codigo), opcoesPeer());
    peer.on('open', () => {
      tentativas = 0;
      localStorage.setItem(CHAVE_SALA, codigo);
      aoMudarEstado?.('pronta', codigo);
    });
    peer.on('connection', cuidarDosDados);
    peer.on('call', (chamada) => {
      chamada.answer();
      const nome = chamada.metadata?.nome || 'Celular';
      chamada.on('stream', (stream) => aoReceberVoz(chamada.peer, stream, nome));
      chamada.on('close', () => aoPerderVoz(chamada.peer));
      chamada.on('error', () => aoPerderVoz(chamada.peer));
      chamada.peerConnection?.addEventListener('connectionstatechange', () => {
        const st = chamada.peerConnection.connectionState;
        if (st === 'failed' || st === 'closed' || st === 'disconnected') aoPerderVoz(chamada.peer);
      });
    });
    peer.on('disconnected', () => {
      if (!peer.destroyed) peer.reconnect();
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // outro aparelho já usa esse código: troca
        peer.destroy();
        codigo = gerarCodigo();
        conectar();
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        aoMudarEstado?.('erro', codigo, err);
        peer.destroy();
        setTimeout(conectar, Math.min(30000, 2000 * 2 ** tentativas++));
      }
    });
  }

  conectar();
  return {
    get codigo() {
      return codigo;
    },
    // Avisa todos os celulares de como está a fila agora.
    avisarFila(resumo) {
      for (const conn of dados) {
        try {
          conn.send({ tipo: 'fila', ...resumo });
        } catch {
          dados.delete(conn);
        }
      }
    },
  };
}
