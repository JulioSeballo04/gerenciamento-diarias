import { firebaseConfig } from './firebase-config.js';

const $ = id => document.getElementById(id);
// Quem entra com usuário (sem @) ganha um e-mail interno, porque o Firebase só aceita e-mail.
// O domínio .example é reservado: nunca recebe e-mail de verdade.
const DOMINIO_USUARIO = 'usuarios.caderno.example';
function paraEmail(v){
  v = String(v||'').trim().toLowerCase();
  if(v.includes('@')) return v;
  if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(v)) throw Object.assign(new Error('usuario'), { code:'app/usuario-invalido' });
  return v + '@' + DOMINIO_USUARIO;
}
const ehUsuario = email => String(email||'').endsWith('@' + DOMINIO_USUARIO);
const paraExibir = email => ehUsuario(email) ? email.slice(0, -(DOMINIO_USUARIO.length + 1)) : (email || '');

const CONFIGURADO = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.apiKey !== 'COLE_AQUI' && firebaseConfig.projectId);

/* =========================================================
   Armazenamento: Firebase (nuvem) ou demonstração (aparelho)
   ========================================================= */
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

async function backendFirebase(){
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-auth.js'),
    import(FB + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() })
  });
  let uid = null;
  const col = () => F.collection(db, 'users', uid, 'atendimentos');
  const perfilRef = () => F.doc(db, 'users', uid);

  return {
    modo: 'nuvem',
    onAuth(cb){ A.onAuthStateChanged(auth, u => { uid = u ? u.uid : null; cb(u ? { uid:u.uid, email:u.email, nome:u.displayName||'' } : null); }); },
    entrar: (email, senha) => A.signInWithEmailAndPassword(auth, email, senha),
    async criar(nome, email, senha){
      const cred = await A.createUserWithEmailAndPassword(auth, email, senha);
      await A.updateProfile(cred.user, { displayName: nome });
      uid = cred.user.uid;
      await F.setDoc(perfilRef(), { nome, email, criadoEm: F.serverTimestamp() }, { merge:true });
    },
    sair: () => A.signOut(auth),
    trocarSenha: email => A.sendPasswordResetEmail(auth, email),
    async lerPerfil(){
      try{ const s = await F.getDoc(perfilRef()); return s.exists() ? s.data() : {}; }catch(e){ return {}; }
    },
    async salvarPerfil(nome){
      if(auth.currentUser) A.updateProfile(auth.currentUser, { displayName: nome }).catch(()=>{});
      F.setDoc(perfilRef(), { nome }, { merge:true }).catch(()=>{});
    },
    assinar(cb, onErro){
      return F.onSnapshot(col(), { includeMetadataChanges:true }, snap => {
        cb(snap.docs.map(d => ({ id:d.id, ...d.data() })), snap.metadata.fromCache);
      }, onErro);
    },
    // Sem internet a gravação fica na fila e sobe sozinha depois; por isso não esperamos o servidor.
    salvar(id, dados){
      const ref = id ? F.doc(col(), id) : F.doc(col());
      F.setDoc(ref, { ...dados, atualizadoEm: F.serverTimestamp() }).catch(e => erroGravacao(e));
    },
    remover(id){ F.deleteDoc(F.doc(col(), id)).catch(e => erroGravacao(e)); },
  };
}

function backendDemo(){
  const K = 'caderno-demo';
  const ler = () => { try{ return JSON.parse(localStorage.getItem(K)) || { conta:null, logado:false, registros:[] }; }catch(e){ return { conta:null, logado:false, registros:[] }; } };
  const gravar = s => { try{ localStorage.setItem(K, JSON.stringify(s)); }catch(e){} };
  let authCb = () => {}, dadosCb = () => {};
  const usuario = s => s.logado && s.conta ? { uid:'demo', email:s.conta.email, nome:s.conta.nome } : null;
  const emitir = () => { const s = ler(); dadosCb(s.registros, false); };
  const erro = code => Object.assign(new Error(code), { code });
  return {
    modo: 'demo',
    onAuth(cb){ authCb = cb; cb(usuario(ler())); },
    async entrar(email, senha){
      const s = ler();
      if(!s.conta || s.conta.email !== email.toLowerCase() || s.conta.senha !== senha) throw erro('auth/invalid-credential');
      s.logado = true; gravar(s); authCb(usuario(s));
    },
    async criar(nome, email, senha){
      if(senha.length < 6) throw erro('auth/weak-password');
      const s = ler(); s.conta = { nome, email: email.toLowerCase(), senha }; s.logado = true; gravar(s); authCb(usuario(s));
    },
    async sair(){ const s = ler(); s.logado = false; gravar(s); authCb(null); },
    async trocarSenha(){ throw erro('demo/sem-email'); },
    async lerPerfil(){ const s = ler(); return { nome: s.conta?.nome || '' }; },
    async salvarPerfil(nome){ const s = ler(); if(s.conta){ s.conta.nome = nome; gravar(s); } },
    assinar(cb){ dadosCb = cb; emitir(); return () => {}; },
    salvar(id, dados){
      const s = ler();
      if(id){ const i = s.registros.findIndex(r => r.id === id); if(i >= 0) s.registros[i] = { id, ...dados }; }
      else s.registros.push({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), ...dados });
      gravar(s); emitir();
    },
    remover(id){ const s = ler(); s.registros = s.registros.filter(r => r.id !== id); gravar(s); emitir(); },
  };
}

function erroGravacao(e){
  console.error(e);
  aviso('Não consegui salvar no servidor. Confira a internet; se continuar, saia e entre de novo.');
}

const MSG_AUTH = {
  'auth/invalid-credential': 'Usuário ou senha incorretos.',
  'auth/wrong-password': 'Usuário ou senha incorretos.',
  'auth/user-not-found': 'Não existe conta com esse usuário. Toque em "Criar conta".',
  'app/usuario-invalido': 'O usuário deve ter de 3 a 40 letras sem acento, números, ponto, hífen ou sublinhado. Ex.: maria.silva',
  'app/reset-usuario': 'Quem entra com usuário não recebe e-mail. Peça para quem configurou o app trocar a senha no Firebase.',
  'auth/invalid-email': 'Esse e-mail não parece certo. Confira se tem @ e ponto.',
  'auth/email-already-in-use': 'Esse usuário ou e-mail já tem conta. Toque em "Entrar".',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 letras ou números.',
  'auth/missing-password': 'Digite a senha.',
  'auth/network-request-failed': 'Sem internet. Conecte-se para entrar na conta.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'demo/sem-email': 'No modo de demonstração não há envio de e-mail.',
};
const msgAuth = e => MSG_AUTH[e && e.code] || 'Algo deu errado. Tente de novo.';

/* =========================================================
   Utilidades
   ========================================================= */
const BRL = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
const money = c => BRL.format((c||0)/100);
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DIAS = ['dom','seg','ter','qua','qui','sex','sáb'];
const pad = n => String(n).padStart(2,'0');
const hoje = () => { const d = new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); };
const norm = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
function parseValor(s){
  s = String(s||'').trim().replace(/R\$|\s/g,'');
  if(!s) return null;
  if(s.includes(',')) s = s.replace(/\./g,'').replace(',','.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n*100) : null;
}
const valorTexto = c => (c/100).toFixed(2).replace('.',',');
function el(tag, cls, txt){ const e = document.createElement(tag); if(cls) e.className = cls; if(txt != null) e.textContent = txt; return e; }
function mostrar(tela){ ['telaCarregando','telaEntrar','telaApp'].forEach(t => $(t).hidden = t !== tela); }
function msgEm(id, t, ok){ const m = $(id); m.textContent = t || ''; m.className = 'msg ' + (ok ? 'ok' : 'erro'); }
const aviso = (t, ok) => msgEm('msg', t, ok);

/* =========================================================
   Estado
   ========================================================= */
let backend, usuario = null, registros = [], parar = null;
let ano, mes, editId = null, confirmaExcluir = false, verTodos = false;
{ const d = new Date(); ano = d.getFullYear(); mes = d.getMonth(); }

/* =========================================================
   Entrar / criar conta
   ========================================================= */
function aba(qual){
  const criar = qual === 'criar';
  $('abaEntrar').setAttribute('aria-selected', String(!criar));
  $('abaCriar').setAttribute('aria-selected', String(criar));
  $('formEntrar').hidden = criar; $('formCriar').hidden = !criar;
}
$('abaEntrar').addEventListener('click', () => aba('entrar'));
$('abaCriar').addEventListener('click', () => aba('criar'));

$('formEntrar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const email = $('e-email').value.trim(), senha = $('e-senha').value;
  if(!email || !senha) return msgEm('msgEntrar', 'Preencha o usuário e a senha.');
  const b = $('btnEntrar'); b.disabled = true; msgEm('msgEntrar', '');
  try{ await backend.entrar(paraEmail(email), senha); }
  catch(e){ msgEm('msgEntrar', msgAuth(e)); }
  finally{ b.disabled = false; }
});
$('formCriar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nome = $('c-nome').value.trim(), email = $('c-email').value.trim(), senha = $('c-senha').value;
  if(!nome) return msgEm('msgCriar', 'Escreva como você quer ser chamada.');
  if(!email || !senha) return msgEm('msgCriar', 'Preencha o usuário e a senha.');
  const b = $('btnCriar'); b.disabled = true; msgEm('msgCriar', '');
  try{ await backend.criar(nome.slice(0,40), paraEmail(email), senha); usuario && (usuario.nome = nome); mostrarNome(nome); }
  catch(e){ msgEm('msgCriar', msgAuth(e)); }
  finally{ b.disabled = false; }
});
$('btnEsqueci').addEventListener('click', async () => {
  const email = $('e-email').value.trim();
  if(!email) return msgEm('msgEntrar', 'Digite seu e-mail acima e toque de novo em "Esqueci minha senha".');
  if(!email.includes('@')) return msgEm('msgEntrar', MSG_AUTH['app/reset-usuario']);
  try{ await backend.trocarSenha(email.trim()); msgEm('msgEntrar', 'Enviamos um e-mail para '+email+' com o link para criar uma senha nova.', true); }
  catch(e){ msgEm('msgEntrar', msgAuth(e)); }
});

/* =========================================================
   Perfil
   ========================================================= */
function mostrarNome(nome){
  const n = (nome || '').trim() || 'você';
  $('nomeTopo').textContent = n;
  $('inicial').textContent = n === 'você' ? '♥' : n.charAt(0).toUpperCase();
}
$('btnPerfil').addEventListener('click', () => {
  $('p-nome').value = usuario?.nome || ''; $('p-email').value = paraExibir(usuario?.email);
  $('btnTrocarSenha').hidden = ehUsuario(usuario?.email);
  msgEm('msgPerfil', ''); $('perfil').showModal();
});
$('formPerfil').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nome = $('p-nome').value.trim().slice(0,40);
  if(!nome) return msgEm('msgPerfil', 'Escreva seu nome.');
  await backend.salvarPerfil(nome);
  usuario.nome = nome; mostrarNome(nome); msgEm('msgPerfil', 'Nome salvo.', true);
});
$('btnTrocarSenha').addEventListener('click', async () => {
  try{ await backend.trocarSenha(usuario.email); msgEm('msgPerfil', 'Enviamos o link para '+usuario.email+'.', true); }
  catch(e){ msgEm('msgPerfil', msgAuth(e)); }
});
$('btnSair').addEventListener('click', async () => { $('perfil').close(); await backend.sair(); });

/* =========================================================
   Painel
   ========================================================= */
const doMes = () => registros.filter(r => r.data && r.data.slice(0,7) === ano+'-'+pad(mes+1));
const doAno = () => registros.filter(r => r.data && r.data.slice(0,4) === String(ano));
const soma = l => l.reduce((s,r) => s + (r.valor||0), 0);

function render(){
  $('monthLabel').textContent = MESES[mes].charAt(0).toUpperCase()+MESES[mes].slice(1)+' de '+ano;
  $('saldoLabel').textContent = 'Saldo de '+MESES[mes];
  const m = doMes();
  $('saldoMes').textContent = money(soma(m));
  $('recebido').textContent = money(soma(m.filter(r => r.pago)));
  $('pendente').textContent = money(soma(m.filter(r => !r.pago)));
  const nf = m.filter(r => r.tipo !== 'manicure').length, nm = m.length - nf;
  const c = $('contagem'); c.textContent = '';
  c.append(el('span','chip', nf+(nf===1?' diária':' diárias')), el('span','chip', nm+(nm===1?' manicure':' manicures')));

  const lista = $('lista'); lista.textContent = '';
  if(!m.length){
    const e = el('div','vazio'); e.append(el('b', null, 'Nenhum trabalho em '+MESES[mes]+' ainda'),
      document.createTextNode('Preencha o formulário acima e toque em Registrar.'));
    lista.appendChild(e);
  } else {
    const porDia = {};
    m.slice().sort((a,b) => b.data.localeCompare(a.data)).forEach(r => { (porDia[r.data] ||= []).push(r); });
    for(const dia of Object.keys(porDia)){
      const [y,mo,d] = dia.split('-').map(Number);
      const h = el('div','dia');
      h.append(el('span', null, DIAS[new Date(y,mo-1,d).getDay()]+', '+pad(d)+'/'+pad(mo)), el('span','num', money(soma(porDia[dia]))));
      lista.appendChild(h);
      for(const r of porDia[dia]){
        const it = el('button', 'item '+(r.tipo==='manicure'?'manicure':'faxina')); it.type = 'button';
        it.setAttribute('aria-label', 'Editar '+(r.local||'registro'));
        const info = el('span','info');
        info.append(el('span','local', r.local || 'Sem local'), el('span','sub', (r.tipo==='manicure'?'Manicure':'Diária')+(r.obs?' · '+r.obs:'')));
        const v = el('span','val num', money(r.valor));
        if(!r.pago) v.appendChild(el('span','chip pend','a receber'));
        it.append(el('span','barra'), info, v);
        it.addEventListener('click', () => editar(r));
        lista.appendChild(it);
      }
    }
  }

  const a = doAno();
  const porMes = Array.from({length:12}, (_,i) => soma(a.filter(r => r.data.slice(5,7) === pad(i+1))));
  const max = Math.max(...porMes, 1);
  const anoEl = $('ano'); anoEl.textContent = '';
  porMes.forEach((v,i) => {
    const b = el('button', 'ybar'+(i===mes?' cur':'')); b.type = 'button';
    b.title = MESES[i]+': '+money(v); b.setAttribute('aria-label', MESES[i]+': '+money(v));
    const bar = el('i'); bar.style.height = Math.round((v/max)*110)+'px';
    b.append(bar, el('span', null, MESES[i].slice(0,3)));
    b.addEventListener('click', () => { mes = i; limpar(); render(); });
    anoEl.appendChild(b);
  });
  $('anoTitle').textContent = 'Saldo de '+ano;
  $('saldoAno').textContent = money(soma(a));
  $('yFax').textContent = money(soma(a.filter(r => r.tipo !== 'manicure')));
  $('yMan').textContent = money(soma(a.filter(r => r.tipo === 'manicure')));
  const ate = ano === new Date().getFullYear() ? new Date().getMonth()+1 : 12;
  $('yMed').textContent = money(Math.round(soma(a)/Math.max(ate,1)));
  renderClientes();
}

/* ---------- clientes salvos ---------- */
function clientes(){
  const map = new Map();
  for(const r of registros){
    if(!r.local) continue;
    const k = norm(r.local);
    const c = map.get(k) || { nome:r.local, vezes:0, ultimo:null };
    c.vezes++;
    if(!c.ultimo || (r.data||'') >= (c.ultimo.data||'')){ c.ultimo = r; c.nome = r.local; }
    map.set(k, c);
  }
  return [...map.values()].sort((a,b) => (b.ultimo.data||'').localeCompare(a.ultimo.data||'') || b.vezes - a.vezes);
}
function renderClientes(){
  const todos = clientes(), box = $('clientes'), cl = $('clist');
  box.hidden = !todos.length; cl.textContent = '';
  if(!todos.length) return;
  const q = norm($('f-local').value);
  let lista = q ? todos.filter(c => norm(c.nome).includes(q)) : todos;
  const exato = q && todos.some(c => norm(c.nome) === q);
  if(exato && lista.length === 1) lista = [];
  $('cliLbl').textContent = q
    ? (lista.length ? 'Clientes parecidas: toque para escolher' : (exato ? 'Cliente escolhida' : 'Cliente nova: entra na lista ao registrar'))
    : 'Toque para escolher uma cliente já salva';
  const LIM = 8, ver = (verTodos || q) ? lista : lista.slice(0, LIM);
  for(const c of ver){
    const b = el('button', 'cli '+(c.ultimo.tipo==='manicure'?'manicure':'faxina')); b.type = 'button';
    b.append(el('span','dot'), document.createTextNode(c.nome));
    b.title = 'Última vez: '+money(c.ultimo.valor)+' · '+c.vezes+(c.vezes===1?' visita':' visitas');
    b.addEventListener('click', () => escolherCliente(c));
    cl.appendChild(b);
  }
  if(!q && lista.length > LIM){
    const m = el('button','cli mais', verTodos ? 'Mostrar menos' : 'Ver todas ('+lista.length+')'); m.type = 'button';
    m.addEventListener('click', () => { verTodos = !verTodos; renderClientes(); });
    cl.appendChild(m);
  }
}
function escolherCliente(c){
  $('f-local').value = c.nome;
  const u = c.ultimo;
  $('t-'+(u.tipo==='manicure'?'manicure':'faxina')).checked = true;
  if(!editId && !$('f-valor').value) $('f-valor').value = valorTexto(u.valor||0);
  renderClientes();
  aviso('Preenchi com o último valor de '+c.nome+': '+money(u.valor)+'. Altere se for diferente.', true);
  $('f-valor').focus();
}
$('f-local').addEventListener('input', renderClientes);

/* ---------- formulário ---------- */
function limpar(){
  editId = null; confirmaExcluir = false; verTodos = false;
  $('formTitle').textContent = 'Novo trabalho'; $('salvar').textContent = 'Registrar';
  $('cancelar').hidden = true; $('excluir').hidden = true; $('excluir').textContent = 'Excluir';
  $('f-valor').value = ''; $('f-local').value = ''; $('f-obs').value = ''; $('f-pago').checked = true;
  const sel = ano+'-'+pad(mes+1);
  $('f-data').value = hoje().slice(0,7) === sel ? hoje() : sel+'-01';
}
function editar(r){
  editId = r.id; confirmaExcluir = false;
  $('formTitle').textContent = 'Editar trabalho'; $('salvar').textContent = 'Salvar alteração';
  $('cancelar').hidden = false; $('excluir').hidden = false; $('excluir').textContent = 'Excluir';
  $('t-'+(r.tipo==='manicure'?'manicure':'faxina')).checked = true;
  $('f-data').value = r.data; $('f-valor').value = valorTexto(r.valor||0);
  $('f-local').value = r.local||''; $('f-obs').value = r.obs||''; $('f-pago').checked = !!r.pago;
  aviso(''); renderClientes();
  $('form').scrollIntoView({ behavior:'smooth', block:'center' });
}
$('form').addEventListener('submit', ev => {
  ev.preventDefault();
  const data = $('f-data').value, valor = parseValor($('f-valor').value);
  if(!data) return aviso('Escolha o dia do trabalho.');
  if(valor === null) return aviso('Digite o valor, por exemplo 150,00.');
  const dados = {
    data, valor,
    tipo: document.querySelector('input[name=tipo]:checked').value,
    local: $('f-local').value.trim().slice(0,120),
    obs: $('f-obs').value.trim().slice(0,300),
    pago: $('f-pago').checked,
  };
  const era = editId;
  backend.salvar(editId, dados);
  const [y,mo] = data.split('-').map(Number); ano = y; mes = mo-1;
  limpar(); render();
  aviso(era ? 'Alteração salva.' : 'Registrado: '+money(valor)+'.', true);
});
$('cancelar').addEventListener('click', () => { limpar(); aviso(''); renderClientes(); });
$('excluir').addEventListener('click', () => {
  if(!editId) return;
  if(!confirmaExcluir){ confirmaExcluir = true; $('excluir').textContent = 'Toque de novo para excluir'; return; }
  backend.remover(editId); limpar(); render(); aviso('Registro excluído.', true);
});
$('prev').addEventListener('click', () => { mes--; if(mes < 0){ mes = 11; ano--; } limpar(); render(); });
$('next').addEventListener('click', () => { mes++; if(mes > 11){ mes = 0; ano++; } limpar(); render(); });

/* =========================================================
   Sessão
   ========================================================= */
async function aoEntrar(u){
  usuario = u; registros = [];
  mostrarNome(u.nome); mostrar('telaApp'); limpar(); render();
  $('status').textContent = backend.modo === 'nuvem' ? 'Carregando seus registros…' : 'Modo de demonstração: salvando só neste aparelho.';
  if(!u.nome){ backend.lerPerfil().then(p => { if(p.nome){ usuario.nome = p.nome; mostrarNome(p.nome); } }); }
  parar = backend.assinar((lista, doCache) => {
    registros = lista; render();
    if(backend.modo === 'nuvem') $('status').textContent = doCache && !navigator.onLine
      ? 'Sem internet: o que você registrar agora será enviado quando a conexão voltar.'
      : 'Tudo salvo na sua conta. Seus dados aparecem em qualquer celular em que você entrar.';
  }, e => { console.error(e); $('status').textContent = 'Não consegui carregar seus registros. Feche e abra o app de novo.'; });
}
function aoSair(){
  if(parar){ parar(); parar = null; }
  usuario = null; registros = [];
  $('e-senha').value = ''; $('c-senha').value = '';
  msgEm('msgEntrar',''); msgEm('msgCriar',''); aba('entrar');
  mostrar('telaEntrar');
}

(async function iniciar(){
  try{ backend = CONFIGURADO ? await backendFirebase() : backendDemo(); }
  catch(e){
    console.error(e); backend = null;
    mostrar('telaCarregando');
    document.querySelector('#telaCarregando p').textContent = 'Não consegui abrir. Conecte-se à internet e abra o app de novo.';
    return;
  }
  $('avisoDemo').hidden = backend.modo !== 'demo';
  backend.onAuth(u => u ? aoEntrar(u) : aoSair());
})();

/* =========================================================
   PWA: instalação e funcionamento offline
   ========================================================= */
if('serviceWorker' in navigator){
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e)));
}
const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedidoInstalar = e; $('btnInstalar').hidden = false; });
$('btnInstalar').addEventListener('click', async () => {
  if(!pedidoInstalar) return;
  pedidoInstalar.prompt(); await pedidoInstalar.userChoice.catch(()=>{});
  pedidoInstalar = null; $('btnInstalar').hidden = true;
});
window.addEventListener('appinstalled', () => { $('btnInstalar').hidden = true; });
const ehIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
let iosFechado = false; try{ iosFechado = localStorage.getItem('dica-ios') === '1'; }catch(e){}
if(ehIos && !instalado && !iosFechado) $('dicaIos').hidden = false;
$('fecharIos').addEventListener('click', () => { $('dicaIos').hidden = true; try{ localStorage.setItem('dica-ios','1'); }catch(e){} });
