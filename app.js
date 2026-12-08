// ================= CONFIGURAÇÃO FIREBASE AUTH (MANTÉM SEU LOGIN) =================
const firebaseConfig = {
  apiKey: "AIzaSyBKbP2dpTJwSiPgDJMsV--7_ZHEaLoMTeQ",
  authDomain: "usinablindada.firebaseapp.com",
  databaseURL: "https://usinablindada-default-rtdb.firebaseio.com",
  projectId: "usinablindada",
  storageBucket: "usinablindada.firebasestorage.app",
  messagingSenderId: "889973029004",
  appId: "1:889973029004:web:225dab2c1d9db4060c23a9",
  measurementId: "G-5TRF4KNW9F"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// ================= CONFIGURAÇÃO SUPABASE (BANCO DE DADOS DEFINITIVO) =================
const SUPABASE_URL = "https://supabase.co";
const SUPABASE_KEY = "sb_publishable_ZUShxQb8uPdz7WbwBllkdA_NGC2SspO";

const SUPABASE_HEADERS = {
  "apikey": SUPABASE_KEY,
  "Authorization": `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
  "Prefer": "resolution=merge-duplicates,return=minimal"
};

const ADMINS_EMAILS = [
  "vieira_dn@zilor.com.br"
];

let usuarioAtual = null;
let tokenAtual = null;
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
