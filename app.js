// ================= CONFIGURAÇÃO SUPABASE (100% BANCO E LOGIN) =================
const PROJETO_SB = "iymqwrhmpllhedtwbzxs";
const SUPABASE_URL = "https://" + PROJETO_SB + ".supabase.co";
const SUPABASE_KEY = "sb_publishable_ZUShxQb8uPdz7WbwBllkdA_NGC2SspO";

const SUPABASE_HEADERS = {
  "apikey": SUPABASE_KEY,
  "Authorization": `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
  "Prefer": "resolution=merge-duplicates,return=minimal"
};

let usuarioAtual = null;
let listaUsuariosNuvem = [];
let anexoAtualBase64 = null;
let anexoAtualTipo = null;
let anexoAtualNome = null;

const ESTRUTURA_SETORES = [
  { nome: 'LAVADOR', subsetores: ['Lavador Geral'], metaPts: 500, meses: 0 },
  { nome: 'OFICINA', subsetores: ['Colhedoras', 'Tratores', 'Caminhões', 'Implementos', 'Hidráulica'], metaPts: 1500, meses: 0 },
  { nome: 'ELÉTRICA', subsetores: ['Elétrica Automotiva', 'Ar-Condicionado'], metaPts: 600, meses: 0 },
  { nome: 'BORRACHARIA', subsetores: ['Borracharia', 'Lubrificação'], metaPts: 600, meses: 0 },
  { nome: 'ALMOXARIFADO', subsetores: ['Almoxarifado Automotivo'], metaPts: 400, meses: 0 },
  { nome: 'FUNILARIA', subsetores: ['Funilaria', 'Solda e Recuperação'], metaPts: 600, meses: 0 },
  { nome: 'ESCRITÓRIO AUTOMOTIVO', subsetores: ['PCM', 'Coordenação / Administrativo'], metaPts: 400, meses: 0 }
];

let appData = JSON.parse(localStorage.getItem('usina_blindada_zilor_v4')) || {
  areas: JSON.parse(JSON.stringify(ESTRUTURA_SETORES)),
  registros: [],
  guardioes: []
};

function escaparHTML(texto) {
  if (texto === null || texto === undefined) return '';
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanearDados() {
  if (!appData.areas || !Array.isArray(appData.areas) || appData.areas.length === 0) {
    appData.areas = JSON.parse(JSON.stringify(ESTRUTURA_SETORES));
  }
  if (!Array.isArray(appData.registros)) appData.registros = [];
  if (!Array.isArray(appData.guardioes)) appData.guardioes = [];

  appData.registros.forEach(r => {
    if (Array.isArray(r.acao)) {
      r.pts = Number(r.acao[1]) || 0;
      r.categoria = r.acao[2] || 'prev';
      r.acao = r.acao[0] || 'Ação Preventiva';
    } else {
      r.pts = Number(r.pts) || 0;
    }
  });
}

sanearDados();

function atualizarStatusNuvem(texto, corBg, corTexto) {
  const el = document.getElementById('syncStatus');
  if (el) {
    el.innerText = texto;
    el.style.background = corBg;
    el.style.color = corTexto;
  }
}

let estaSalvando = false;

async function salvarStorage(noEspecifico = null) {
  sanearDados();
  localStorage.setItem('usina_blindada_zilor_v4', JSON.stringify(appData));
  renderizarTudo();

  estaSalvando = true;
  atualizarStatusNuvem("⏳ Salvando no Supabase...", "#fff3e0", "#ef6c00");
  try {
    if (!noEspecifico || noEspecifico === 'registros') {
      if (appData.registros.length > 0) {
        const linhasRegistros = appData.registros.map(r => ({
          id: String(r.id),
          dados: r
        }));

        const respReg = await fetch(`${SUPABASE_URL}/rest/v1/registros?on_conflict=id`, {
          method: 'POST',
          headers: SUPABASE_HEADERS,
          body: JSON.stringify(linhasRegistros)
        });

        if (!respReg.ok) {
          const erro = await respReg.text();
          throw new Error(`Erro registros (${respReg.status}): ${erro}`);
        }
      }
    }

    if (!noEspecifico || noEspecifico === 'areas' || noEspecifico === 'guardioes') {
      const linhasConfig = [
        { chave: 'areas', dados: appData.areas },
        { chave: 'guardioes', dados: appData.guardioes }
      ];

      const respCfg = await fetch(`${SUPABASE_URL}/rest/v1/configuracoes?on_conflict=chave`, {
        method: 'POST',
        headers: SUPABASE_HEADERS,
        body: JSON.stringify(linhasConfig)
      });

      if (!respCfg.ok) {
        const erro = await respCfg.text();
        throw new Error(`Erro config (${respCfg.status}): ${erro}`);
      }
    }

    atualizarStatusNuvem("☁️ Salvo no Supabase", "#e8f5e9", "#1b5e20");
  } catch (e) {
    console.error("Erro Supabase:", e);
    alert("⚠️ Erro ao salvar no Supabase: " + e.message);
    atualizarStatusNuvem("⚠️ Erro ao salvar", "#ffebee", "#c62828");
  } finally {
    estaSalvando = false;
  }
}

async function carregarUsuariosNuvem() {
  try {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?select=email,nome,perfil&order=criado_em.asc`, {
      headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` }
    });
    if (resp.ok) {
      listaUsuariosNuvem = await resp.json();
      if (usuarioAtual) renderizarTudo();
    }
  } catch (e) {
    console.error("Erro ao buscar usuários:", e);
  }
}

function obterTodosUsuarios() {
  const mapa = {};
  listaUsuariosNuvem.forEach(u => {
    const loginCurto = u.email.split('@')[0];
    mapa[u.email] = {
      nome: u.nome,
      role: u.perfil,
      labelRole: u.perfil === 'admin' ? 'Admin / Coordenação' : 'Liderança / Operação',
      protegido: loginCurto === 'vieira_dn' || loginCurto === 'alves_sn'
    };
  });
  return mapa;
}

async function carregarDaNuvem(mostrarAviso = false) {
  if (estaSalvando) return;
  if (mostrarAviso) atualizarStatusNuvem("⏳ Buscando...", "#fff3e0", "#ef6c00");
  try {
    const [respReg, respCfg] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/registros?select=dados&order=criado_em.desc`, {
        headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` }
      }),
      fetch(`${SUPABASE_URL}/rest/v1/configuracoes?select=chave,dados`, {
        headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` }
      })
    ]);

    if (estaSalvando) return;

    if (respReg.ok && respCfg.ok) {
      const rowsReg = await respReg.json();
      const rowsCfg = await respCfg.json();

      const listaRegistros = rowsReg.map(item => item.dados).filter(Boolean);
      const cfgAreas = rowsCfg.find(c => c.chave === 'areas')?.dados;
      const cfgGuardioes = rowsCfg.find(c => c.chave === 'guardioes')?.dados;

      if (rowsReg.length === 0 && rowsCfg.length === 0 && appData.registros.length > 0) {
        await salvarStorage();
      } else {
        appData = {
          areas: cfgAreas || JSON.parse(JSON.stringify(ESTRUTURA_SETORES)),
          registros: listaRegistros,
          guardioes: cfgGuardioes || []
        };
        sanearDados();
        localStorage.setItem('usina_blindada_zilor_v4', JSON.stringify(appData));
        if (usuarioAtual) renderizarTudo();
      }
      atualizarStatusNuvem("☁️ Sincronizado (Supabase)", "#e8f5e9", "#1b5e20");
    } else {
      if (mostrarAviso) atualizarStatusNuvem("⚠️ Erro leitura", "#ffebee", "#c62828");
    }
  } catch (e) {
    console.error("Oscilação Supabase:", e);
    if (mostrarAviso) atualizarStatusNuvem("⚠️ Instabilidade Rede", "#fff3e0", "#ef6c00");
  }
}

setInterval(() => {
  if (usuarioAtual && !estaSalvando) carregarDaNuvem(false);
}, 12000);

function alternarSenha(idCampo = 'loginPass') {
  const inp = document.getElementById(idCampo);
  if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
}

window.addEventListener('DOMContentLoaded', () => {
  const sessaoSalva = localStorage.getItem('usina_blindada_sessao_sb');
  const usuarioSalvo = localStorage.getItem('usina_blindada_usuario_salvo');
  const loginInput = document.getElementById('loginUser');
  if (usuarioSalvo && loginInput) loginInput.value = usuarioSalvo;

  if (sessaoSalva) {
    try {
      usuarioAtual = JSON.parse(sessaoSalva);
      iniciarSessao();
    } catch (e) {
      localStorage.removeItem('usina_blindada_sessao_sb');
    }
  }
});

async function fazerLogin() {
  let userInput = document.getElementById('loginUser').value.trim().toLowerCase();
  const pass = document.getElementById('loginPass').value.trim();
  const erro = document.getElementById('loginErro');
  const btn = document.getElementById('btnEntrar');

  if (!userInput || !pass) {
    erro.innerText = "Preencha o usuário e a senha.";
    erro.style.display = 'block';
    return;
  }

  const emailBusca = userInput.includes('@') ? userInput : `${userInput}@zilor.com.br`;

  btn.innerText = "Autenticando...";
  btn.disabled = true;

  try {
    const urlBusca = `${SUPABASE_URL}/rest/v1/usuarios?email=eq.${encodeURIComponent(emailBusca)}&senha=eq.${encodeURIComponent(pass)}&select=email,nome,perfil`;
    const resp = await fetch(urlBusca, {
      headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}` }
    });

    if (!resp.ok) throw new Error("Falha ao consultar servidor.");
    const encontrados = await resp.json();

    if (encontrados.length === 0) {
      erro.innerText = "Usuário ou senha inválidos.";
      erro.style.display = 'block';
      return;
    }

    const u = encontrados[0];
    const isAdmin = u.perfil === 'admin';
    const iniciais = u.nome.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase() || u.email.substring(0, 2).toUpperCase();

    usuarioAtual = {
      email: u.email,
      nome: u.nome,
      role: isAdmin ? 'admin' : 'lider',
      labelRole: isAdmin ? 'Admin / Coordenação' : 'Liderança / Operação',
      avatar: iniciais
    };

    erro.style.display = 'none';
    localStorage.setItem('usina_blindada_usuario_salvo', userInput);
    localStorage.setItem('usina_blindada_sessao_sb', JSON.stringify(usuarioAtual));
    iniciarSessao();
  } catch (e) {
    erro.innerText = `Erro de conexão: ${e.message}`;
    erro.style.display = 'block';
  } finally {
    btn.innerText = "Entrar no Sistema";
    btn.disabled = false;
  }
}

function iniciarSessao() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('appScreen').style.display = 'block';

  document.getElementById('userNameDisplay').innerText = usuarioAtual.nome;
  document.getElementById('userRoleDisplay').innerText = usuarioAtual.labelRole;
  document.getElementById('userAvatar').innerText = usuarioAtual.avatar;
  const topbarUser = document.getElementById('topbarUserName');
  if (topbarUser) topbarUser.innerText = `👤 ${usuarioAtual.nome}`;

  document.querySelectorAll('.admin-only').forEach(el => {
    el.style.display = usuarioAtual.role === 'admin' ? '' : 'none';
  });

  renderizarTudo();
  carregarDaNuvem(true);
  carregarUsuariosNuvem();
}

function sairSistema() {
  usuarioAtual = null;
  localStorage.removeItem('usina_blindada_sessao_sb');
  document.getElementById('loginPass').value = '';
  document.getElementById('appScreen').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'flex';
}

function toggleMenu() {
  document.getElementById('sidebar').classList.toggle('open');
}

function mudarAba(aba, el) {
  ['timeline', 'registrar', 'validacao', 'guardiao', 'config', 'usuarios'].forEach(id => {
    const elem = document.getElementById('aba-' + id);
    if (elem) elem.style.display = 'none';
  });
  document.getElementById('aba-' + aba).style.display = 'block';

  if (el) {
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    el.classList.add('active');
  }
  if (aba === 'usuarios') carregarUsuariosNuvem();
  document.getElementById('sidebar').classList.remove('open');
}

async function criarNovoUsuario() {
  if (!usuarioAtual || usuarioAtual.role !== 'admin') return;

  const loginRaw = document.getElementById('novoUserLogin').value.trim().toLowerCase().replace(/\s+/g, '_');
  const senha = document.getElementById('novoUserSenha').value.trim();
  const nome = document.getElementById('novoUserNome').value.trim();
  const role = document.getElementById('novoUserRole').value;

  if (!loginRaw || !senha || !nome) {
    alert("Preencha o Login, a Senha e o Nome de Exibição.");
    return;
  }

  const emailNovo = loginRaw.includes('@') ? loginRaw : `${loginRaw}@zilor.com.br`;

  try {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/usuarios`, {
      method: 'POST',
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        email: emailNovo,
        senha: senha,
        nome: nome,
        perfil: role
      })
    });

    if (!resp.ok) {
      if (resp.status === 409) {
        alert("⚠️ Já existe um usuário cadastrado com esse login!");
        return;
      }
      const txt = await resp.text();
      throw new Error(txt);
    }

    document.getElementById('novoUserLogin').value = '';
    document.getElementById('novoUserSenha').value = '';
    document.getElementById('novoUserNome').value = '';

    await carregarUsuariosNuvem();
    alert(`✅ Usuário "${loginRaw}" cadastrado com sucesso!`);
  } catch (e) {
    alert("⚠️ Erro ao cadastrar usuário: " + e.message);
  }
}

async function excluirUsuario(email) {
  if (!usuarioAtual || usuarioAtual.role !== 'admin') return;
  if (email.startsWith('vieira_dn') || email.startsWith('alves_sn')) {
    alert("Usuários padrão não podem ser excluídos.");
    return;
  }
  if (confirm(`Deseja remover o acesso do usuário "${email}"?`)) {
    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?email=eq.${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: {
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`
        }
      });
      if (resp.ok) {
        await carregarUsuariosNuvem();
      } else {
        alert("⚠️ Erro ao excluir usuário.");
      }
    } catch (e) {
      alert("⚠️ Erro de conexão: " + e.message);
    }
  }
}

// Item 2.2: Processar foto/PDF e exibir preview na tela
function processarArquivoProva(input) {
  const file = input.files[0];
  const statusEl = document.getElementById('statusAnexo');
  const previewWrap = document.getElementById('previewAnexoWrap');
  const previewImg = document.getElementById('previewAnexoImg');

  anexoAtualBase64 = null;
  anexoAtualTipo = null;
  anexoAtualNome = null;
  if (previewWrap) previewWrap.style.display = 'none';
  if (previewImg) previewImg.src = '';

  if (!file) {
    statusEl.innerText = '';
    return;
  }

  anexoAtualNome = file.name;

  if (file.type === 'application/pdf') {
    if (file.size > 1.5 * 1024 * 1024) {
      alert("⚠️ O PDF excede 1.5MB. Escolha um PDF menor para salvar rápido na nuvem.");
      input.value = '';
      statusEl.innerText = '';
      return;
    }
    statusEl.innerText = "⏳ Carregando PDF...";
    const reader = new FileReader();
    reader.onload = function(e) {
      anexoAtualBase64 = e.target.result;
      anexoAtualTipo = 'pdf';
      statusEl.innerText = `✅ PDF pronto: ${file.name}`;
    };
    reader.readAsDataURL(file);
  } else if (file.type.startsWith('image/')) {
    statusEl.innerText = "⏳ Comprimindo imagem...";
    const reader = new FileReader();
    reader.onload = function(e) {
      const img = new Image();
      img.onload = function() {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 850;
        const MAX_HEIGHT = 850;
        let width = img.width;
        let height = img.height;

        if (width > height && width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        } else if (height > MAX_HEIGHT) {
          width *= MAX_HEIGHT / height;
          height = MAX_HEIGHT;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        anexoAtualBase64 = canvas.toDataURL('image/jpeg', 0.65);
        anexoAtualTipo = 'imagem';
        statusEl.innerText = `✅ Foto pronta: ${file.name}`;

        if (previewWrap && previewImg) {
          previewImg.src = anexoAtualBase64;
          previewWrap.style.display = 'block';
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  } else {
    alert("Formato não suportado. Anexe uma imagem (JPG/PNG) ou PDF.");
    input.value = '';
    statusEl.innerText = '';
  }
}

function abrirModalProva(idRegistro) {
  const reg = appData.registros.find(r => r.id === idRegistro);
  if (!reg || !reg.provaData) return;

  const titulo = document.getElementById('modalProvaTitulo');
  const corpo = document.getElementById('modalProvaCorpo');
  const drtTexto = reg.drt ? ` - DRT: ${reg.drt}` : '';
  titulo.innerText = `📎 Prova — ${reg.id} (${reg.colab}${drtTexto} | ${reg.area})`;

  if (reg.provaTipo === 'pdf') {
    corpo.innerHTML = `<iframe src="${reg.provaData}"></iframe>`;
  } else {
    corpo.innerHTML = `<img src="${reg.provaData}" alt="Prova Anexada">`;
  }

  document.getElementById('modalProva').style.display = 'flex';
}

function fecharModalProva() {
  document.getElementById('modalProva').style.display = 'none';
  document.getElementById('modalProvaCorpo').innerHTML = '';
}

function carregarSubsetores() {
  const areaNome = document.getElementById('areaSelect').value;
  const areaObj = appData.areas.find(a => a.nome === areaNome);
  const subSelect = document.getElementById('subAreaSelect');
  subSelect.innerHTML = '';
  if (areaObj) {
    areaObj.subsetores.forEach(sub => {
      subSelect.innerHTML += `<option value="${escaparHTML(sub)}">${escaparHTML(sub)}</option>`;
    });
  }
}

function atualizarPontuacaoAutomatica() {
  const val = document.getElementById('acaoSelect').value.split('|');
  document.getElementById('pontosInput').value = Number(val[1]) || 0;
}

// Item 2.1: Autocompletar Nome ao digitar DRT conhecido
function buscarNomePorDrt(drtDigitado) {
  const drtLimpo = drtDigitado.trim();
  if (drtLimpo.length < 3) return;
  const encontrado = appData.registros.find(r => r.drt && String(r.drt).trim() === drtLimpo);
  if (encontrado && encontrado.colab) {
    document.getElementById('colaborador').value = encontrado.colab;
  }
}

function enviarAcao() {
  const area = document.getElementById('areaSelect').value;
  const subArea = document.getElementById('subAreaSelect').value;
  const colab = document.getElementById('colaborador').value.trim();
  const drt = document.getElementById('drtColaborador').value.trim();
  const acaoRaw = document.getElementById('acaoSelect').value.split('|');
  const acao = acaoRaw[0];
  const pts = Number(acaoRaw[1]) || 0;
  const categoria = acaoRaw[2] || 'prev';
  const evidencia = document.getElementById('evidencia').value.trim();

  if (!colab || !drt || !evidencia) {
    alert("Preencha o DRT, o nome do colaborador e a evidência.");
    return;
  }

  const novo = {
    id: 'UB-' + Math.floor(1000 + Math.random() * 9000),
    data: new Date().toLocaleDateString('pt-BR'),
    area,
    subArea,
    colab,
    drt,
    acao,
    pts,
    categoria,
    evidencia,
    provaData: anexoAtualBase64 || null,
    provaTipo: anexoAtualTipo || null,
    provaNome: anexoAtualNome || null,
    status: 'Pendente',
    validadoPor: '-',
    motivoRecusa: ''
  };

  appData.registros.unshift(novo);

  document.getElementById('colaborador').value = '';
  document.getElementById('drtColaborador').value = '';
  document.getElementById('evidencia').value = '';
  document.getElementById('arquivoProva').value = '';
  document.getElementById('statusAnexo').innerText = '';
  const previewWrap = document.getElementById('previewAnexoWrap');
  if (previewWrap) previewWrap.style.display = 'none';
  anexoAtualBase64 = null;
  anexoAtualTipo = null;
  anexoAtualNome = null;

  salvarStorage('registros');
  mudarAba('timeline');
}

// Item 2.6: Justificativa obrigatória/opcional ao recusar ação
function validarRegistro(id, decisao) {
  const reg = appData.registros.find(r => r.id === id);
  if (reg) {
    if (decisao === 'Recusado') {
      const motivo = prompt("Informe o motivo da recusa (ex: Foto ilegível, ação duplicada):");
      if (motivo === null) return;
      reg.motivoRecusa = motivo.trim() || 'Sem justificativa informada';
    } else {
      reg.motivoRecusa = '';
    }
    reg.status = decisao;
    reg.validadoPor = usuarioAtual.nome;
    salvarStorage('registros');
  }
}

function excluirRegistro(id) {
  if (!usuarioAtual || usuarioAtual.role !== 'admin') return;
  if (confirm(`Deseja realmente excluir o registro ${id}?`)) {
    appData.registros = appData.registros.filter(r => r.id !== id);
    salvarStorage('registros');
  }
}

function enviarGuardiao() {
  const area = document.getElementById('guardiaoAreaSelect').value;
  const indicado = document.getElementById('guardiaoIndicado').value.trim();
  const indicadoPor = document.getElementById('guardiaoPor').value.trim();
  const criterio = document.getElementById('guardiaoCriterio').value;
  const justificativa = document.getElementById('guardiaoJust').value.trim();

  if (!indicado || !indicadoPor || !justificativa) {
    alert("Preencha todos os campos da indicação.");
    return;
  }

  appData.guardioes.unshift({
    id: 'GB-' + Math.floor(1000 + Math.random() * 9000),
    data: new Date().toLocaleDateString('pt-BR'),
    area,
    indicado,
    indicadoPor,
    criterio,
    justificativa,
    status: 'Aguardando Comitê Trimestral'
  });

  document.getElementById('guardiaoIndicado').value = '';
  document.getElementById('guardiaoJust').value = '';
  salvarStorage('guardioes');
}

// Item 2.7: Homologar ou recusar indicação Guardião Blindado
function decidirGuardiao(idx, novoStatus) {
  if (!usuarioAtual || usuarioAtual.role !== 'admin') return;
  if (appData.guardioes[idx]) {
    appData.guardioes[idx].status = novoStatus;
    salvarStorage('guardioes');
  }
}
function salvarConfiguracoes() {
  appData.areas.forEach((a, idx) => {
    a.metaPts = Number(document.getElementById(`cfg_meta_${idx}`).value) || 500;
    a.meses = Number(document.getElementById(`cfg_mes_${idx}`).value) || 0;
  });
  alert("Metas e meses atualizados com sucesso!");
  salvarStorage('areas');
  mudarAba('timeline');
}

async function zerarTudo() {
  const senha = prompt("🔒 Digite a senha de segurança para zerar todos os dados:");
  if (senha === null) return;
  if (senha !== "0105") {
    alert("❌ Senha incorreta! Ação cancelada.");
    return;
  }

  if (confirm("⚠️ Senha confirmada! Deseja realmente zerar todos os lançamentos e voltar todos os indicadores para 0%? (Os usuários cadastrados serão mantidos)")) {
    try {
      // 1. Apaga todos os registros no Supabase via REST API (fetch)
      const res = await fetch(`${SUPABASE_URL}/rest/v1/registros?id=not.is.null`, {
        method: 'DELETE',
        headers: SUPABASE_HEADERS
      });

      if (!res.ok) {
        const erroTexto = await res.text();
        alert("❌ Erro ao apagar do Supabase: " + erroTexto);
        return;
      }

      // 2. Zera os dados na tela e no navegador
      appData.areas = JSON.parse(JSON.stringify(ESTRUTURA_SETORES));
      appData.registros = [];
      appData.guardioes = [];
      salvarStorage();

      alert("✅ Dados zerados com sucesso no banco e no sistema!");
      location.reload();
    } catch (err) {
      alert("❌ Erro de conexão ao zerar dados: " + err.message);
    }
  }
}


function calcularIndicadoresSetor(nomeSetor) {
  const regsValidados = filtrarRegistrosPorPeriodo(appData.registros).filter(r => r.area === nomeSetor && r.status === 'Validado');
  if (regsValidados.length === 0) {
    return { pontos: 0, icc: 0, ibm: 0, criteriosCumpridos: 0 };
  }

  let pontos = 0, temDDS = false, temTrein = false, temAudit = false, temPrev = false, temComp = false, desvios = 0;

  regsValidados.forEach(r => {
    const ptsItem = Number(r.pts) || 0;
    pontos += ptsItem;
    if (ptsItem < 0 || r.categoria === 'desvio') {
      desvios++;
    } else {
      if (r.categoria === 'dds') temDDS = true;
      if (r.categoria === 'trein') temTrein = true;
      if (r.categoria === 'audit') temAudit = true;
      if (r.categoria === 'prev') temPrev = true;
      if (r.categoria === 'comp') temComp = true;
    }
  });

  let criteriosCumpridos = 0;
  if (temDDS) criteriosCumpridos++;
  if (temTrein) criteriosCumpridos++;
  if (temAudit) criteriosCumpridos++;
  if (temPrev || temComp) criteriosCumpridos++;
  if (desvios === 0) criteriosCumpridos += 2;

  const icc = Math.round((criteriosCumpridos / 6) * 1000) / 10;

  let ibm = 0;
  if (temDDS) ibm += 20;
  if (temAudit) ibm += 20;
  if (temPrev || temComp) ibm += 20;
  if (temTrein) ibm += 20;
  if (desvios === 0) ibm += 20;
  else ibm += Math.max(0, 20 - (desvios * 10));

  return { pontos, icc, ibm, criteriosCumpridos };
}

// Item 2.3: Desenhar Gráfico na Tela Inicial
function desenharGraficoDashboard() {
  const canvas = document.getElementById('graficoDashboard');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const margemEsq = 45, margemDir = 15, margemTopo = 22, margemBase = 42;
  const areaW = canvas.width - margemEsq - margemDir;
  const areaH = canvas.height - margemTopo - margemBase;

  ctx.strokeStyle = '#e0e0e0';
  ctx.lineWidth = 1;
  ctx.font = '10px Segoe UI, Arial';
  ctx.fillStyle = '#666';
  ctx.textAlign = 'right';

  for (let i = 0; i <= 5; i++) {
    const val = i * 20;
    const y = margemTopo + areaH - (areaH * (val / 100));
    ctx.beginPath();
    ctx.moveTo(margemEsq, y);
    ctx.lineTo(margemEsq + areaW, y);
    ctx.stroke();
    ctx.fillText(val + '%', margemEsq - 6, y + 3);
  }

  const colW = areaW / (appData.areas.length || 1);
  appData.areas.forEach((a, idx) => {
    const calc = calcularIndicadoresSetor(a.nome);
    const metaPts = Number(a.metaPts) || 0;
    const percReal = metaPts > 0 ? Math.round((calc.pontos / metaPts) * 1000) / 10 : 0;
    const val = Math.max(0, Math.min(100, percReal));

    const barW = Math.min(44, colW * 0.5);
    const barH = (val / 100) * areaH;
    const x = margemEsq + idx * colW + (colW - barW) / 2;
    const y = margemTopo + areaH - barH;

    ctx.fillStyle = val >= 100 ? '#1b5e20' : '#2e7d32';
    ctx.fillRect(x, y, barW, barH);

    ctx.fillStyle = '#1f2d27';
    ctx.font = 'bold 10px Segoe UI, Arial';
    ctx.textAlign = 'center';
    ctx.fillText(percReal.toFixed(1).replace('.', ',') + '%', x + barW / 2, y - 5);

    ctx.fillStyle = '#333';
    ctx.font = 'bold 9.5px Segoe UI, Arial';
    const nomeCurto = a.nome.length > 13 ? a.nome.substring(0, 12) + '.' : a.nome;
    ctx.fillText(nomeCurto, x + barW / 2, margemTopo + areaH + 16);
  });
}

// Item 2.4: Ranking Top 5 Colaboradores por DRT
function renderizarTop5() {
  const tbodyTop5 = document.getElementById('tabelaTop5');
  if (!tbodyTop5) return;

  const mapa = {};
 filtrarRegistrosPorPeriodo(appData.registros).forEach(r => {
    if (r.status === 'Validado' && (Number(r.pts) || 0) > 0) {
      const chave = (r.drt && String(r.drt).trim()) ? String(r.drt).trim() : r.colab.trim().toLowerCase();
      if (!mapa[chave]) {
        mapa[chave] = { nome: r.colab, drt: r.drt || '-', pts: 0 };
      }
      mapa[chave].pts += Number(r.pts) || 0;
    }
  });

  const ranking = Object.values(mapa).sort((a, b) => b.pts - a.pts).slice(0, 5);
  tbodyTop5.innerHTML = '';

  if (ranking.length === 0) {
    tbodyTop5.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:15px; color:#777;">Nenhuma ação validada ainda.</td></tr>`;
    return;
  }

  const medalhas = ['🥇', '🥈', '🥉', '4º', '5º'];
  ranking.forEach((item, idx) => {
    tbodyTop5.innerHTML += `
      <tr>
        <td><strong>${medalhas[idx]}</strong></td>
        <td><strong>${escaparHTML(item.nome)}</strong><br><small style="color:#666;">DRT: ${escaparHTML(item.drt)}</small></td>
        <td><span class="badge bg-green">+${item.pts}</span></td>
      </tr>
    `;
  });
}
function filtrarRegistrosPorPeriodo(lista) {
  const sel = document.getElementById('filtroPeriodoDashboard');
  const periodo = sel ? sel.value : 'todos';
  if (periodo === 'todos') return lista;

  const hoje = new Date();
  const mesAtual = hoje.getMonth();
  const anoAtual = hoje.getFullYear();

  return lista.filter(r => {
    if (!r.data) return false;
    const partes = r.data.split('/');
    if (partes.length !== 3) return false;
    const dataReg = new Date(Number(partes[2]), Number(partes[1]) - 1, Number(partes[0]));

    if (periodo === 'mes_atual') {
      return dataReg.getMonth() === mesAtual && dataReg.getFullYear() === anoAtual;
    }
    if (periodo === 'mes_anterior') {
      const mesAnt = mesAtual === 0 ? 11 : mesAtual - 1;
      const anoAnt = mesAtual === 0 ? anoAtual - 1 : anoAtual;
      return dataReg.getMonth() === mesAnt && dataReg.getFullYear() === anoAnt;
    }
    if (periodo === 'semana') {
      const diffDias = (hoje - dataReg) / (1000 * 60 * 60 * 24);
      return diffDias >= 0 && diffDias <= 7;
    }
    return true;
  });
}
function copiarResumoWhatsApp() {

  const aprovados = appData.registros.filter(r => r.status === 'Validado');
  const pendentes = appData.registros.filter(r => r.status === 'Pendente').length;
  const totalPts = aprovados.reduce((acc, r) => acc + (Number(r.pts) || 0), 0);

  let liderNome = 'Nenhum';
  let liderPts = 0;
  appData.areas.forEach(a => {
    const ptsSetor = aprovados.filter(r => r.area === a.nome).reduce((s, r) => s + (Number(r.pts) || 0), 0);
    if (ptsSetor > liderPts) {
      liderPts = ptsSetor;
      liderNome = a.nome;
    }
  });

  const hojeStr = new Date().toLocaleDateString('pt-BR');
  const texto = `🛡️ *BOLETIM USINA BLINDADA - ZILOR* (${hojeStr})\n\n` +
    `✅ *Pontuação Validada:* ${totalPts} pts\n` +
    `🏆 *Setor Líder:* ${liderNome} (${liderPts} pts)\n` +
    `⏳ *Aguardando Validação:* ${pendentes} ação(ões)\n\n` +
    `🔗 Acesse o painel: https://mariotti018-eng.` + `github.io/usinablindada`;


  navigator.clipboard.writeText(texto).then(() => {
    alert("✅ Resumo copiado! Agora é só colar (Ctrl+V) no grupo do WhatsApp.");
  }).catch(() => {
    prompt("Copie o resumo abaixo:", texto);
  });
}

function renderizarTudo() {
  const sel1 = document.getElementById('areaSelect');
  const sel2 = document.getElementById('guardiaoAreaSelect');
  const selFiltro = document.getElementById('filtroSetor');
  const areaSelecionadaAntes = sel1.value;
  const filtroSetorAntes = selFiltro ? selFiltro.value : '';

  sel1.innerHTML = '';
  sel2.innerHTML = '';
  if (selFiltro) selFiltro.innerHTML = '<option value="">Todos os Setores</option>';

  const tbodyAreas = document.getElementById('tabelaAreas');
  const tbodyConfig = document.getElementById('tabelaConfig');
  tbodyAreas.innerHTML = '';
  tbodyConfig.innerHTML = '';

  let totalPontosGeral = 0, somaPercMetasSetores = 0, somaIccGeral = 0, somaIbmGeral = 0;

  appData.areas.forEach((a, idx) => {
    sel1.innerHTML += `<option value="${escaparHTML(a.nome)}">${escaparHTML(a.nome)}</option>`;
    sel2.innerHTML += `<option value="${escaparHTML(a.nome)}">${escaparHTML(a.nome)}</option>`;
    if (selFiltro) selFiltro.innerHTML += `<option value="${escaparHTML(a.nome)}">${escaparHTML(a.nome)}</option>`;

    const calc = calcularIndicadoresSetor(a.nome);
    totalPontosGeral += calc.pontos;
    somaIccGeral += calc.icc;
    somaIbmGeral += calc.ibm;

    let metaPts = Number(a.metaPts) || 0;
    let percMetaReal = metaPts > 0 ? Math.round((calc.pontos / metaPts) * 100) : 0;
    let percMetaBarra = percMetaReal < 0 ? 0 : (percMetaReal > 100 ? 100 : percMetaReal);
    somaPercMetasSetores += percMetaBarra;

    let cert = 'Não Elegível', certClasse = 'bg-gray';
    const atingiuMeta = metaPts > 0 && calc.pontos >= metaPts;
    if (atingiuMeta && calc.criteriosCumpridos === 6 && calc.icc > 93) {
      const mesesAtivos = Math.max(1, Number(a.meses) || 1);
      if (mesesAtivos >= 24) { cert = '💎 Diamante (24m)'; certClasse = 'bg-diamante'; }
      else if (mesesAtivos >= 12) { cert = '🥇 Ouro (12m)'; certClasse = 'bg-ouro'; }
      else if (mesesAtivos >= 6) { cert = '🥈 Prata (6m)'; certClasse = 'bg-prata'; }
      else if (mesesAtivos >= 3) { cert = '🥉 Bronze (3m)'; certClasse = 'bg-bronze'; }
      else { cert = `⏳ Em curso (${mesesAtivos}/3m)`; certClasse = 'bg-blue'; }
    }

    let badgeIcc = calc.icc > 93 ? 'bg-green' : (calc.icc > 0 ? 'bg-yellow' : 'bg-gray');
    let badgeIbm = 'bg-gray';
    if (calc.ibm >= 90) badgeIbm = 'bg-green';
    else if (calc.ibm >= 80) badgeIbm = 'bg-blue';
    else if (calc.ibm >= 70) badgeIbm = 'bg-yellow';
    else if (calc.ibm > 0) badgeIbm = 'bg-red';

    const pillsHtml = a.subsetores.map(s => `<span class="sub-pill">${escaparHTML(s)}</span>`).join('');

    tbodyAreas.innerHTML += `
      <tr>
        <td><strong>${escaparHTML(a.nome)}</strong><div style="margin-top:3px;">${pillsHtml}</div></td>
        <td><strong>${calc.pontos}</strong> / ${metaPts} pts</td>
        <td>
          <div class="mini-bar-wrap">
            <div class="mini-bar-bg"><div class="mini-bar-fill" style="width:${percMetaBarra}%; background:#2e7d32;"></div></div>
            <strong>${percMetaBarra}%</strong>
          </div>
        </td>
        <td><span class="badge ${badgeIcc}">${calc.icc}%</span><br><small style="color:#777;">${calc.criteriosCumpridos}/6 crit.</small></td>
        <td><span class="badge ${badgeIbm}">${calc.ibm} pts</span></td>
        <td><span class="badge ${certClasse}">${cert}</span></td>
      </tr>
    `;

    tbodyConfig.innerHTML += `
      <tr>
        <td><strong>${escaparHTML(a.nome)}</strong></td>
        <td><input type="number" id="cfg_meta_${idx}" value="${metaPts}" style="width:95px;"></td>
        <td><input type="number" id="cfg_mes_${idx}" value="${a.meses}" style="width:75px;"></td>
      </tr>
    `;
  });

  if (areaSelecionadaAntes) sel1.value = areaSelecionadaAntes;
  if (selFiltro && filtroSetorAntes) selFiltro.value = filtroSetorAntes;
  carregarSubsetores();

  const totalSetores = appData.areas.length || 1;
  const mediaMetaGeral = Math.round((somaPercMetasSetores / totalSetores) * 10) / 10;
  const mediaIccGeral = Math.round((somaIccGeral / totalSetores) * 10) / 10;
  const mediaIbmGeral = Math.round(somaIbmGeral / totalSetores);

  let faixaIbmTexto = 'Aguardando lançamentos (0)';
  if (totalPontosGeral > 0 || mediaIbmGeral > 0) {
    if (mediaIbmGeral >= 90) faixaIbmTexto = 'Excelente (90-100)';
    else if (mediaIbmGeral >= 80) faixaIbmTexto = 'Bom (80-89)';
    else if (mediaIbmGeral >= 70) faixaIbmTexto = 'Atenção (70-79)';
    else faixaIbmTexto = 'Crítico (<70)';
  }

  document.getElementById('cardPontos').innerText = totalPontosGeral;
  document.getElementById('cardMetaPerc').innerText = `${mediaMetaGeral}% da meta geral (média dos ${totalSetores} setores)`;
  document.getElementById('cardIcc').innerText = mediaIccGeral + '%';
  document.getElementById('cardIbm').innerText = mediaIbmGeral;
  document.getElementById('cardIbmFaixa').innerText = `Faixa: ${faixaIbmTexto}`;
  document.getElementById('cardGuardioes').innerText = appData.guardioes.length;

  desenharGraficoDashboard();
  renderizarTop5();

  const tbodyHist = document.getElementById('tabelaHistorico');
  const tbodyPend = document.getElementById('tabelaPendentes');
  tbodyHist.innerHTML = '';
  tbodyPend.innerHTML = '';

  const fSetor = selFiltro ? selFiltro.value : '';
  const fStatus = document.getElementById('filtroStatus') ? document.getElementById('filtroStatus').value : '';
  const fMes = document.getElementById('filtroMes') ? document.getElementById('filtroMes').value : '';
  const fBusca = document.getElementById('filtroBusca') ? document.getElementById('filtroBusca').value.trim().toLowerCase() : '';
  const isAdmin = usuarioAtual && usuarioAtual.role === 'admin';

  let countPend = 0, countHistExibidos = 0;

  appData.registros.forEach(r => {
    const ptsNum = Number(r.pts) || 0;
    let corPts = ptsNum < 0 ? 'bg-red' : 'bg-green';
    let sinal = ptsNum > 0 ? '+' : '';
    let corStatus = r.status === 'Validado' ? 'bg-green' : (r.status === 'Recusado' ? 'bg-red' : 'bg-yellow');

    const btnProvaHtml = r.provaData
      ? `<button class="btn-sm bg-blue" onclick="abrirModalProva('${escaparHTML(r.id)}')">📎 Ver Prova</button>`
      : `<small style="color:#999;">Sem anexo</small>`;

    const motivoHtml = (r.status === 'Recusado' && r.motivoRecusa)
      ? `<br><small style="color:#c62828; font-weight:600;">Motivo: ${escaparHTML(r.motivoRecusa)}</small>`
      : '';

    const bateSetor = !fSetor || r.area === fSetor;
    const bateStatus = !fStatus || r.status === fStatus;
    const bateMes = !fMes || (r.data && r.data.includes(fMes));
    const bateBusca = !fBusca || (r.colab + ' ' + (r.drt || '') + ' ' + r.acao + ' ' + r.evidencia + ' ' + r.subArea).toLowerCase().includes(fBusca);

    if (bateSetor && bateStatus && bateMes && bateBusca) {
      countHistExibidos++;
      const tdExcluir = isAdmin
        ? `<td><button class="btn-sm bg-red" onclick="excluirRegistro('${escaparHTML(r.id)}')" title="Excluir registro">🗑️</button></td>`
        : '';

      tbodyHist.innerHTML += `
        <tr>
          <td><strong>${escaparHTML(r.id)}</strong><br><small>${escaparHTML(r.data)}</small></td>
          <td><strong>${escaparHTML(r.area)}</strong><br><span class="sub-pill">${escaparHTML(r.subArea)}</span></td>
          <td>${escaparHTML(r.colab)}</td>
          <td><strong>${escaparHTML(r.drt || '-')}</strong></td>
          <td><strong>${escaparHTML(r.acao)}</strong><br><small style="color:#666;">${escaparHTML(r.evidencia)}</small></td>
          <td>${btnProvaHtml}</td>
          <td><span class="badge ${corPts}">${sinal}${ptsNum}</span></td>
          <td><span class="badge ${corStatus}">${escaparHTML(r.status)}</span><br><small style="color:#777;">${escaparHTML(r.validadoPor)}</small>${motivoHtml}</td>
          ${tdExcluir}
        </tr>
      `;
    }

    if (r.status === 'Pendente') {
      countPend++;
      tbodyPend.innerHTML += `
        <tr>
          <td><strong>${escaparHTML(r.id)}</strong><br><small>${escaparHTML(r.data)}</small></td>
          <td><strong>${escaparHTML(r.area)}</strong><br><span class="sub-pill">${escaparHTML(r.subArea)}</span></td>
          <td>${escaparHTML(r.colab)}</td>
          <td><strong>${escaparHTML(r.drt || '-')}</strong></td>
          <td><strong>${escaparHTML(r.acao)}</strong><br><small style="color:#666;">${escaparHTML(r.evidencia)}</small></td>
          <td>${btnProvaHtml}</td>
          <td><span class="badge ${corPts}">${sinal}${ptsNum}</span></td>
          <td>
            <button class="btn-sm bg-green" onclick="validarRegistro('${escaparHTML(r.id)}', 'Validado')">Aprovar</button>
            <button class="btn-sm bg-red" onclick="validarRegistro('${escaparHTML(r.id)}', 'Recusado')">Recusar</button>
          </td>
        </tr>
      `;
    }
  });

  if (countHistExibidos === 0) {
    tbodyHist.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:15px;">Nenhum lançamento encontrado.</td></tr>`;
  }

  document.getElementById('badgePendentes').innerText = countPend;
  if (countPend === 0) {
    tbodyPend.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:15px;">Nenhum registro aguardando validação.</td></tr>`;
  }

  const tbodyGua = document.getElementById('tabelaGuardioes');
  tbodyGua.innerHTML = '';
  if (appData.guardioes.length === 0) {
    tbodyGua.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:15px;">Nenhuma indicação registrada neste trimestre.</td></tr>`;
  } else {
    appData.guardioes.forEach((g, idx) => {
      let corGua = g.status === 'Homologado (Guardião)' ? 'bg-green' : (g.status === 'Não Homologado' ? 'bg-red' : 'bg-blue');
      const tdAcaoGua = isAdmin
        ? `<td>
            <button class="btn-sm bg-green" onclick="decidirGuardiao(${idx}, 'Homologado (Guardião)')">Homologar</button>
            <button class="btn-sm bg-red" onclick="decidirGuardiao(${idx}, 'Não Homologado')">Recusar</button>
          </td>`
        : '';

      tbodyGua.innerHTML += `
        <tr>
          <td>${escaparHTML(g.data)}</td>
          <td><strong>${escaparHTML(g.area)}</strong></td>
          <td>🏆 <strong>${escaparHTML(g.indicado)}</strong><br><small>Por: ${escaparHTML(g.indicadoPor)}</small></td>
          <td>${escaparHTML(g.criterio)}</td>
          <td>${escaparHTML(g.justificativa)}</td>
          <td><span class="badge ${corGua}">${escaparHTML(g.status)}</span></td>
          ${tdAcaoGua}
        </tr>
      `;
    });
  }

  const tbodyUsers = document.getElementById('tabelaUsuarios');
  if (tbodyUsers) {
    tbodyUsers.innerHTML = '';
    const todosUsers = obterTodosUsuarios();
    Object.keys(todosUsers).forEach(login => {
      const u = todosUsers[login];
      const badgeRole = u.role === 'admin' ? 'bg-green' : 'bg-blue';
      const acaoBtn = u.protegido
        ? `<span class="badge bg-gray">🔒 Padrão Protegido</span>`
        : `<button class="btn-sm bg-red" onclick="excluirUsuario('${escaparHTML(login)}')">🗑️ Excluir</button>`;

      tbodyUsers.innerHTML += `
        <tr>
          <td><strong>${escaparHTML(login)}</strong></td>
          <td>${escaparHTML(u.nome)}</td>
          <td><span class="badge ${badgeRole}">${escaparHTML(u.labelRole)}</span></td>
          <td>${u.protegido ? 'Sistema' : 'Nuvem (Custom)'}</td>
          <td>${acaoBtn}</td>
        </tr>
      `;
    });
  }
}

function exportarExcel() {
  const totalSetores = appData.areas.length || 1;
  let totalPontosGeral = 0, totalMetaGeral = 0, somaPercMetas = 0, somaIcc = 0, somaIbm = 0, totalValidadosGeral = 0, totalPendentesGeral = 0;
  const linhasSetores = [], labelsGrafico = [], valoresGrafico = [];

  appData.areas.forEach(a => {
    const calc = calcularIndicadoresSetor(a.nome);
    const regsSetor = appData.registros.filter(r => r.area === a.nome);
    const qtdValidados = regsSetor.filter(r => r.status === 'Validado').length;
    const qtdPendentes = regsSetor.filter(r => r.status === 'Pendente').length;
    const metaPts = Number(a.metaPts) || 0;
    const percMetaReal = metaPts > 0 ? Math.round((calc.pontos / metaPts) * 1000) / 10 : 0;
    const percMetaBarra = Math.max(0, Math.min(100, percMetaReal));

    totalPontosGeral += calc.pontos;
    totalMetaGeral += metaPts;
    somaPercMetas += percMetaBarra;
    somaIcc += calc.icc;
    somaIbm += calc.ibm;
    totalValidadosGeral += qtdValidados;
    totalPendentesGeral += qtdPendentes;

    labelsGrafico.push(a.nome);
    valoresGrafico.push(percMetaBarra);

    let faixaIbm = 'Aguardando';
    if (calc.ibm >= 90) faixaIbm = 'Excelente';
    else if (calc.ibm >= 80) faixaIbm = 'Bom';
    else if (calc.ibm >= 70) faixaIbm = 'Atenção';
    else if (calc.ibm > 0) faixaIbm = 'Crítico';

    let cert = 'Não Elegível';
    if (metaPts > 0 && calc.pontos >= metaPts && calc.criteriosCumpridos === 6 && calc.icc > 93) {
      const m = Math.max(1, Number(a.meses) || 1);
      if (m >= 24) cert = 'Diamante (24m)';
      else if (m >= 12) cert = 'Ouro (12m)';
      else if (m >= 6) cert = 'Prata (6m)';
      else if (m >= 3) cert = 'Bronze (3m)';
      else cert = `Em Curso (${m}/3m)`;
    }

    linhasSetores.push({
      nome: a.nome, qtdValidados, qtdPendentes, pontos: calc.pontos, metaPts,
      progresso: percMetaReal.toFixed(1).replace('.', ',') + '%',
      icc: calc.icc.toFixed(1).replace('.', ',') + '%', iccNum: calc.icc,
      ibm: calc.ibm, faixaIbm, cert
    });
  });

  const mediaMetaGeral = (somaPercMetas / totalSetores).toFixed(1).replace('.', ',') + '%';
  const mediaIccGeral = (somaIcc / totalSetores).toFixed(1).replace('.', ',') + '%';
  const mediaIbmGeral = Math.round(somaIbm / totalSetores);
  let faixaIbmGeral = mediaIbmGeral >= 90 ? 'Excelente' : (mediaIbmGeral >= 80 ? 'Bom' : (mediaIbmGeral >= 70 ? 'Atenção' : (mediaIbmGeral > 0 ? 'Crítico' : 'Aguardando')));

  const canvas = document.createElement('canvas');
  canvas.width = 860; canvas.height = 300;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1f2d27'; ctx.font = 'bold 18px Segoe UI, Arial'; ctx.textAlign = 'center';
  ctx.fillText('Progresso da Meta por Setor (%)', canvas.width / 2, 30);

  const margemEsq = 60, margemDir = 30, margemTopo = 55, margemBase = 65;
  const areaW = canvas.width - margemEsq - margemDir, areaH = canvas.height - margemTopo - margemBase;
  ctx.strokeStyle = '#e0e0e0'; ctx.lineWidth = 1; ctx.font = '11px Arial'; ctx.fillStyle = '#666'; ctx.textAlign = 'right';

  for (let i = 0; i <= 5; i++) {
    const val = i * 20, y = margemTopo + areaH - (areaH * (val / 100));
    ctx.beginPath(); ctx.moveTo(margemEsq, y); ctx.lineTo(margemEsq + areaW, y); ctx.stroke();
    ctx.fillText(val + '%', margemEsq - 8, y + 4);
  }

  const colW = areaW / labelsGrafico.length;
  labelsGrafico.forEach((lbl, idx) => {
    const val = valoresGrafico[idx], barW = Math.min(48, colW * 0.52), barH = (val / 100) * areaH;
    const x = margemEsq + idx * colW + (colW - barW) / 2, y = margemTopo + areaH - barH;
    ctx.fillStyle = '#2e7d32'; ctx.fillRect(x, y, barW, barH);
    ctx.fillStyle = '#1f2d27'; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center';
    ctx.fillText(val.toFixed(1).replace('.', ',') + '%', x + barW / 2, y - 6);
    ctx.fillStyle = '#333'; ctx.font = '10px Arial';
    ctx.fillText(lbl.length > 13 ? lbl.substring(0, 12) + '.' : lbl, x + barW / 2, margemTopo + areaH + 18);
  });

  const graficoBase64 = canvas.toDataURL('image/png');
  const tr = '<' + 'tr>', trF = '<' + '/tr>', td = '<' + 'td', tdF = '<' + '/td>', th = '<' + 'th', thF = '<' + '/th>';

  let htmlExcel = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org"><head><meta charset="UTF-8"><style> body { font-family: 'Segoe UI', Arial, sans-serif; } table { border-collapse: collapse; width: 100%; } .banner-titulo { background-color: #141f1a; color: #ffffff; font-size: 16pt; font-weight: bold; padding: 12px; border: 1px solid #141f1a; } .banner-sub { background-color: #1f2d27; color: #a5d6a7; font-size: 9pt; font-style: italic; padding: 6px 12px; border: 1px solid #1f2d27; } .card-top { background-color: #f4f6f9; color: #555555; font-size: 8pt; font-weight: bold; text-align: center; border: 1px solid #cccccc; padding: 6px; } .card-val { background-color: #ffffff; color: #1f2d27; font-size: 15pt; font-weight: bold; text-align: center; border-left: 1px solid #cccccc; border-right: 1px solid #cccccc; padding: 8px; } .card-sub { background-color: #ffffff; color: #777777; font-size: 8pt; font-style: italic; text-align: center; border-left: 1px solid #cccccc; border-right: 1px solid #cccccc; border-bottom: 1px solid #cccccc; padding: 4px; } .sec-header { background-color: #2e7d32; color: #ffffff; font-size: 10pt; font-weight: bold; padding: 8px 10px; border: 1px solid #1b5e20; } .th-dark { background-color: #1f2d27; color: #ffffff; font-size: 9pt; font-weight: bold; text-align: center; padding: 7px; border: 1px solid #141f1a; } .td-cell { font-size: 9pt; padding: 6px 8px; border: 1px solid #d9d9d9; text-align: center; } .td-left { font-size: 9pt; padding: 6px 8px; border: 1px solid #d9d9d9; text-align: left; } .tr-total { background-color: #e8f5e9; font-weight: bold; color: #1b5e20; } </style></head><body><table> ${tr}${td} colspan="10" class="banner-titulo">USINA BLINDADA — MANUTENÇÃO AUTOMOTIVA (ZILOR)${tdF}${trF} ${tr}${td} colspan="10" class="banner-sub">Programa de Segurança, Prevenção e Reconhecimento | Painel Executivo (${new Date().toLocaleDateString('pt-BR')})${tdF}${trF} ${tr}${td} colspan="10" style="height:10px;">${tdF}${trF} ${tr}${td} colspan="2" class="card-top">PONTUAÇÃO VALIDADA${tdF}${td} colspan="2" class="card-top">META COLETIVA (%)${tdF}${td} colspan="2" class="card-top">ICC MÉDIO (META >93%)${tdF}${td} colspan="2" class="card-top">NOTA MÉDIA IBM (0-100)${tdF}${td} colspan="2" class="card-top">INDICAÇÕES GUARDIÃO${tdF}${trF} ${tr}${td} colspan="2" class="card-val">${totalPontosGeral}${tdF}${td} colspan="2" class="card-val">${mediaMetaGeral}${tdF}${td} colspan="2" class="card-val">${mediaIccGeral}${tdF}${td} colspan="2" class="card-val">${mediaIbmGeral}${tdF}${td} colspan="2" class="card-val">${appData.guardioes.length}${tdF}${trF} ${tr}${td} colspan="2" class="card-sub">Pontos aprovados${tdF}${td} colspan="2" class="card-sub">Acumulado vs. Meta${tdF}${td} colspan="2" class="card-sub">Requisito > 93%${tdF}${td} colspan="2" class="card-sub">Índice de Blindagem${tdF}${td} colspan="2" class="card-sub">Reconhecimento individual${tdF}${trF} ${tr}${td} colspan="10" style="height:12px;">${tdF}${trF} ${tr}${td} colspan="10" class="sec-header">DESEMPENHO POR SETOR DA MANUTENÇÃO AUTOMOTIVA${tdF}${trF} ${tr}${th} class="th-dark" style="text-align:left;">Setor Principal${thF}${th} class="th-dark">Ações Validadas${thF}${th} class="th-dark">Pendentes${thF}${th} class="th-dark">Pontos Válidos${thF}${th} class="th-dark">Meta Pontos${thF}${th} class="th-dark">Progresso (%)${thF}${th} class="th-dark">ICC (%)${thF}${th} class="th-dark">Nota IBM${thF}${th} class="th-dark">Faixa IBM${thF}${th} class="th-dark">Certificação${thF}${trF}`;

  linhasSetores.forEach(s => {
    const corIcc = s.iccNum > 93 ? '#2e7d32' : (s.iccNum > 0 ? '#c62828' : '#555555');
    htmlExcel += `${tr}${td} class="td-left"><strong>${s.nome}</strong>${tdF}${td} class="td-cell">${s.qtdValidados}${tdF}${td} class="td-cell">${s.qtdPendentes}${tdF}${td} class="td-cell"><strong>${s.pontos}</strong>${tdF}${td} class="td-cell">${s.metaPts}${tdF}${td} class="td-cell">${s.progresso}${tdF}${td} class="td-cell" style="color:${corIcc}; font-weight:bold;">${s.icc}${tdF}${td} class="td-cell"><strong>${s.ibm}</strong>${tdF}${td} class="td-cell">${s.faixaIbm}${tdF}${td} class="td-cell">${s.cert}${tdF}${trF}`;
  });

  htmlExcel += `${tr} class="tr-total">${td} class="td-left">TOTAL / MÉDIA MANUTENÇÃO AUTOMOTIVA${tdF}${td} class="td-cell">${totalValidadosGeral}${tdF}${td} class="td-cell">${totalPendentesGeral}${tdF}${td} class="td-cell">${totalPontosGeral}${tdF}${td} class="td-cell">${totalMetaGeral}${tdF}${td} class="td-cell">${mediaMetaGeral}${tdF}${td} class="td-cell">${mediaIccGeral}${tdF}${td} class="td-cell">${mediaIbmGeral}${tdF}${td} class="td-cell">${faixaIbmGeral}${tdF}${td} class="td-cell">-${tdF}${trF} ${tr}${td} colspan="10" style="height:15px;">${tdF}${trF} ${tr}${td} colspan="10" style="text-align:center;"><img src="cid:grafico_setores" width="780" height="270" />${tdF}${trF} ${tr}${td} colspan="10" style="height:15px;">${tdF}${trF} ${tr}${td} colspan="10" class="sec-header">HISTÓRICO DETALHADO DE REGISTROS E EVIDÊNCIAS${tdF}${trF} ${tr}${th} class="th-dark">ID / Data${thF}${th} class="th-dark">Setor Principal${thF}${th} class="th-dark">Subsetor${thF}${th} class="th-dark">Colaborador${thF}${th} class="th-dark">DRT${thF}${th} class="th-dark">Ação${thF}${th} class="th-dark">Evidência${thF}${th} class="th-dark">Pontos${thF}${th} class="th-dark">Status${thF}${th} class="th-dark">Validado Por${thF}${trF}`;

  appData.registros.forEach(r => {
    const ptsNum = Number(r.pts) || 0;
    const corStatus = r.status === 'Validado' ? '#2e7d32' : (r.status === 'Recusado' ? '#c62828' : '#ef6c00');
    htmlExcel += `${tr}${td} class="td-cell">${escaparHTML(r.id)} (${escaparHTML(r.data)})${tdF}${td} class="td-cell">${escaparHTML(r.area)}${tdF}${td} class="td-cell">${escaparHTML(r.subArea)}${tdF}${td} class="td-left">${escaparHTML(r.colab)}${tdF}${td} class="td-cell"><strong>${escaparHTML(r.drt || '-')}</strong>${tdF}${td} class="td-left">${escaparHTML(r.acao)}${tdF}${td} class="td-left">${escaparHTML(r.evidencia)}${tdF}${td} class="td-cell"><strong>${ptsNum > 0 ? '+' + ptsNum : ptsNum}</strong>${tdF}${td} class="td-cell" style="color:${corStatus}; font-weight:bold;">${escaparHTML(r.status)}${tdF}${td} class="td-cell">${escaparHTML(r.validadoPor)}${tdF}${trF}`;
  });

  htmlExcel += `${tr}${td} colspan="10" style="height:15px;">${tdF}${trF} ${tr}${td} colspan="10" class="sec-header">INDICAÇÕES — GUARDIÃO BLINDADO${tdF}${trF} ${tr}${th} class="th-dark">Data${thF}${th} class="th-dark" colspan="2">Setor${thF}${th} class="th-dark" colspan="2">Colaborador Indicado${thF}${th} class="th-dark" colspan="2">Critério${thF}${th} class="th-dark" colspan="2">Justificativa${thF}${th} class="th-dark">Status Comitê${thF}${trF}`;

  appData.guardioes.forEach(g => {
    htmlExcel += `${tr}${td} class="td-cell">${escaparHTML(g.data)}${tdF}${td} class="td-cell" colspan="2">${escaparHTML(g.area)}${tdF}${td} class="td-left" colspan="2"><strong>${escaparHTML(g.indicado)}</strong> (Por: ${escaparHTML(g.indicadoPor)})${tdF}${td} class="td-left" colspan="2">${escaparHTML(g.criterio)}${tdF}${td} class="td-left" colspan="2">${escaparHTML(g.justificativa)}${tdF}${td} class="td-cell"><strong>${escaparHTML(g.status)}</strong>${tdF}${trF}`;
  });

  htmlExcel += `</table></body></html>`;

  const base64Limpo = graficoBase64.replace(/^data:image\/png;base64,/, '');
  const boundary = '----=_NextPart_Zilor_Usina_Blindada';
  const mhtml = [
    'MIME-Version: 1.0', `Content-Type: multipart/related; boundary="${boundary}"`, '',
    `--${boundary}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: 8bit', '',
    htmlExcel, '',
    `--${boundary}`, 'Content-Type: image/png', 'Content-Transfer-Encoding: base64',
    'Content-ID: <grafico_setores>', 'Content-Location: grafico_setores.png', '',
    base64Limpo, '', `--${boundary}--`
  ].join('\r\n');

  const blob = new Blob([mhtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Usina_Blindada_Zilor_Painel_${new Date().toISOString().slice(0,10)}.xls`;
  a.click();
}
