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
  // Os dados ficam em contas/<usuário>: se a conta for recriada no Firebase com o mesmo usuário, nada se perde.
  let chave = null;
  const col = () => F.collection(db, 'contas', chave, 'atendimentos');
  const perfilRef = () => F.doc(db, 'contas', chave);

  return {
    modo: 'nuvem',
    onAuth(cb){ A.onAuthStateChanged(auth, u => { chave = u ? paraExibir(u.email) : null; cb(u ? { uid:u.uid, email:u.email, nome:u.displayName||'' } : null); }); },
    entrar: (email, senha) => A.signInWithEmailAndPassword(auth, email, senha),
    sair: () => A.signOut(auth),
    async trocarSenha(atual, nova){
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, atual));
      await A.updatePassword(u, nova);
    },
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
    // Demonstração: o primeiro acesso cria a conta de teste no aparelho.
    async entrar(email, senha){
      const s = ler();
      if(!s.conta) s.conta = { nome:'', email: email.toLowerCase(), senha };
      if(s.conta.email !== email.toLowerCase() || s.conta.senha !== senha) throw erro('auth/invalid-credential');
      s.logado = true; gravar(s); authCb(usuario(s));
    },
    async sair(){ const s = ler(); s.logado = false; gravar(s); authCb(null); },
    async trocarSenha(atual, nova){
      const s = ler(); if(!s.conta || s.conta.senha !== atual) throw erro('auth/invalid-credential');
      s.conta.senha = nova; gravar(s);
    },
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
  'auth/user-not-found': 'Não existe conta com esse usuário. Confira se digitou certo.',
  'app/usuario-invalido': 'O usuário deve ter de 3 a 40 letras sem acento, números, ponto, hífen ou sublinhado. Ex.: maria.silva',
  'auth/invalid-email': 'Esse e-mail não parece certo. Confira se tem @ e ponto.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 letras ou números.',
  'auth/missing-password': 'Digite a senha.',
  'auth/network-request-failed': 'Sem internet. Conecte-se para entrar na conta.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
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
   Entrar (as contas são criadas no console do Firebase)
   ========================================================= */
$('formEntrar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const email = $('e-email').value.trim(), senha = $('e-senha').value;
  if(!email || !senha) return msgEm('msgEntrar', 'Preencha o usuário e a senha.');
  const b = $('btnEntrar'); b.disabled = true; msgEm('msgEntrar', '');
  try{ await backend.entrar(paraEmail(email), senha); }
  catch(e){ msgEm('msgEntrar', msgAuth(e)); }
  finally{ b.disabled = false; }
});
/* =========================================================
   Perfil
   ========================================================= */
function nomePadrao(email){
  const p = paraExibir(email).split('@')[0].split(/[._-]/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : '';
}
function mostrarNome(nome){
  const n = (nome || '').trim() || 'você';
  $('nomeTopo').textContent = n;
  $('inicial').textContent = n === 'você' ? '♥' : n.charAt(0).toUpperCase();
}
$('btnPerfil').addEventListener('click', () => {
  $('p-nome').value = usuario?.nome || nomePadrao(usuario?.email); $('p-email').value = paraExibir(usuario?.email);
  $('s-usuario').value = paraExibir(usuario?.email); $('s-atual').value = ''; $('s-nova').value = ''; msgEm('msgSenha', '');
  msgEm('msgPerfil', ''); $('perfil').showModal();
});
$('formPerfil').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nome = $('p-nome').value.trim().slice(0,40);
  if(!nome) return msgEm('msgPerfil', 'Escreva seu nome.');
  await backend.salvarPerfil(nome);
  usuario.nome = nome; mostrarNome(nome); msgEm('msgPerfil', 'Nome salvo.', true);
});
$('formSenha').addEventListener('submit', async ev => {
  ev.preventDefault();
  const atual = $('s-atual').value, nova = $('s-nova').value;
  if(!atual || !nova) return msgEm('msgSenha', 'Preencha a senha atual e a nova.');
  if(nova.length < 6) return msgEm('msgSenha', 'A nova senha precisa ter pelo menos 6 caracteres.');
  const b = $('btnSenha'); b.disabled = true;
  try{
    await backend.trocarSenha(atual, nova);
    $('s-atual').value = ''; $('s-nova').value = '';
    msgEm('msgSenha', 'Senha trocada. Use a nova senha da próxima vez que entrar.', true);
  }catch(e){
    const c = e && e.code;
    msgEm('msgSenha', (c === 'auth/invalid-credential' || c === 'auth/wrong-password') ? 'A senha atual está errada.' : msgAuth(e));
  }finally{ b.disabled = false; }
});
$('btnSair').addEventListener('click', async () => { $('perfil').close(); await backend.sair(); });

/* =========================================================
   Painel
   ========================================================= */
// status: 'agendado' (vou fazer), 'feito' ou 'nao_feito'. Registros antigos sem status contam como feitos.
const status = r => r.status || 'feito';
const feito = r => status(r) === 'feito';
const doMesTodos = () => registros.filter(r => r.data && r.data.slice(0,7) === ano+'-'+pad(mes+1));
const doMes = () => doMesTodos().filter(feito);
const doAno = () => registros.filter(r => feito(r) && r.data && r.data.slice(0,4) === String(ano));
const soma = l => l.reduce((s,r) => s + (r.valor||0), 0);
const dataCurta = d => { const [y,mo,dd] = d.split('-').map(Number); return DIAS[new Date(y,mo-1,dd).getDay()]+', '+pad(dd)+'/'+pad(mo); };
let diaSel = null;

function itemRegistro(r, comData){
  const st = status(r);
  const it = el('button', 'item '+(r.tipo==='manicure'?'manicure':'faxina')+' status-'+(st==='nao_feito'?'nao':st)); it.type = 'button';
  it.setAttribute('aria-label', 'Editar '+(r.local||'registro'));
  const info = el('span','info');
  info.append(el('span','local', r.local || 'Sem local'),
    el('span','sub', (comData ? dataCurta(r.data)+' · ' : '')+(r.tipo==='manicure'?'Manicure':'Diária')+(r.obs?' · '+r.obs:'')));
  const v = el('span','val num', money(r.valor));
  if(st === 'agendado') v.appendChild(el('span','chip agendado','marcado'));
  else if(st === 'nao_feito') v.appendChild(el('span','chip nao','não fiz'));
  else if(!r.pago) v.appendChild(el('span','chip pend','a receber'));
  it.append(el('span','barra'), info, v);
  it.addEventListener('click', () => editar(r));
  return it;
}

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
  const ag = doMesTodos().filter(r => status(r) === 'agendado');
  if(ag.length) c.append(el('span','chip', ag.length+(ag.length===1?' marcado':' marcados')+' · '+money(soma(ag))+' previsto'));

  const lista = $('lista'); lista.textContent = '';
  if(!m.length){
    const e = el('div','vazio'); e.append(el('b', null, 'Nenhum trabalho em '+MESES[mes]+' ainda'),
      document.createTextNode('Quando você confirmar ou registrar um trabalho feito, ele aparece aqui.'));
    lista.appendChild(e);
  } else {
    const porDia = {};
    m.slice().sort((a,b) => b.data.localeCompare(a.data)).forEach(r => { (porDia[r.data] ||= []).push(r); });
    for(const dia of Object.keys(porDia)){
      const [y,mo,d] = dia.split('-').map(Number);
      const h = el('div','dia');
      h.append(el('span', null, DIAS[new Date(y,mo-1,d).getDay()]+', '+pad(d)+'/'+pad(mo)), el('span','num', money(soma(porDia[dia]))));
      lista.appendChild(h);
      for(const r of porDia[dia]) lista.appendChild(itemRegistro(r));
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
  renderAgenda();
  renderConfirmar();
}

/* ---------- agenda (calendário) ---------- */
function renderAgenda(){
  const cal = $('cal'); cal.textContent = '';
  const primeiro = new Date(ano, mes, 1).getDay();
  const dias = new Date(ano, mes+1, 0).getDate();
  const h = hoje(), pre = ano+'-'+pad(mes+1)+'-';
  if(!diaSel || diaSel.slice(0,7) !== ano+'-'+pad(mes+1)) diaSel = h.slice(0,7) === pre.slice(0,7) ? h : pre+'01';
  const porDia = {};
  for(const r of doMesTodos()) (porDia[r.data] ||= []).push(r);
  for(let i = 0; i < primeiro; i++){ const v = el('span','vazio-cel'); cal.appendChild(v); }
  for(let d = 1; d <= dias; d++){
    const data = pre+pad(d), lst = porDia[data] || [];
    const pend = lst.some(r => status(r) === 'agendado' && data <= h);
    const b = el('button', (data===h?'hoje ':'')+(data===diaSel?'sel ':'')+(pend?'pend':'')); b.type = 'button';
    b.setAttribute('aria-label', d+' de '+MESES[mes]+(lst.length ? ', '+lst.length+(lst.length===1?' trabalho':' trabalhos') : ''));
    b.appendChild(el('b', null, String(d)));
    if(lst.length){
      const pts = el('span','pts');
      for(const r of lst.slice(0,4)){
        const st = status(r);
        pts.appendChild(el('i', 'pt '+(st==='nao_feito' ? 'nao' : st)+' '+(r.tipo==='manicure'?'manicure':'faxina')));
      }
      b.appendChild(pts);
    }
    b.addEventListener('click', () => { diaSel = data; renderAgenda(); });
    cal.appendChild(b);
  }
  // trabalhos do dia escolhido
  const lst = (porDia[diaSel] || []).slice().sort((a,b) => (a.local||'').localeCompare(b.local||''));
  $('diaSelTitulo').textContent = (diaSel === h ? 'Hoje, ' : '') + dataCurta(diaSel);
  const box = $('diaSelLista'); box.textContent = '';
  if(!lst.length) box.appendChild(el('div','vazio', diaSel < h ? 'Nenhum trabalho neste dia.' : 'Nada marcado para este dia.'));
  for(const r of lst) box.appendChild(itemRegistro(r));
}
$('btnMarcarDia').addEventListener('click', () => {
  limpar(); $('f-data').value = diaSel; ajustarQuando();
  $('form').scrollIntoView({ behavior:'smooth', block:'start' });
  $('f-local').focus({ preventScroll:true });
});

/* ---------- confirmações ("notificação") ---------- */
const pendentes = () => registros.filter(r => status(r) === 'agendado' && r.data && r.data <= hoje()).sort((a,b) => a.data.localeCompare(b.data));
function renderConfirmar(){
  const pend = pendentes();
  $('confirmar').hidden = !pend.length;
  try{ pend.length ? navigator.setAppBadge?.(pend.length) : navigator.clearAppBadge?.(); }catch(e){}
  if(!pend.length) return;
  $('confTitulo').textContent = pend.length === 1 ? 'Confirme seu trabalho' : 'Confirme seus '+pend.length+' trabalhos';
  const box = $('confLista'); box.textContent = '';
  for(const r of pend){
    const item = el('div','conf-item');
    const topo = el('div','conf-topo'), info = el('span','info');
    info.append(el('span','local', r.local || 'Sem local'),
      el('span','sub', (r.data === hoje() ? 'Hoje' : dataCurta(r.data))+' · '+(r.tipo==='manicure'?'Manicure':'Diária')));
    topo.append(info, el('span','val num', money(r.valor)));
    const bot = el('div','conf-bot');
    const op = (txt, cls, mud, msg) => {
      const b = el('button', cls, txt); b.type = 'button';
      b.addEventListener('click', () => {
        const { id, ...dados } = r;
        backend.salvar(id, { ...dados, ...mud });
        aviso(msg, true);
      });
      return b;
    };
    bot.append(
      op('✓ Fiz e recebi', 'sim', { status:'feito', pago:true }, 'Confirmado: '+money(r.valor)+' entrou no saldo.'),
      op('Fiz, falta receber', 'meio', { status:'feito', pago:false }, 'Confirmado: '+money(r.valor)+' entrou como "a receber".'),
      op('✗ Não fiz', 'nao', { status:'nao_feito', pago:false }, 'Marcado como não feito. Não entra no saldo.')
    );
    item.append(topo, bot);
    box.appendChild(item);
  }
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
// Data futura: só "Vou fazer". Data passada: só "Já fiz". Hoje: as duas.
function ajustarQuando(){
  const d = $('f-data').value, h = hoje();
  const fiz = $('q-fiz'), vou = $('q-vou');
  fiz.disabled = !!d && d > h; vou.disabled = !!d && d < h;
  if(fiz.disabled) vou.checked = true;
  if(vou.disabled) fiz.checked = true;
  const marcando = vou.checked;
  $('linhaPago').hidden = marcando;
  $('salvar').textContent = editId ? 'Salvar alteração' : (marcando ? 'Marcar na agenda' : 'Registrar');
}
$('f-data').addEventListener('change', ajustarQuando);
$('q-fiz').addEventListener('change', ajustarQuando);
$('q-vou').addEventListener('change', ajustarQuando);

function limpar(){
  editId = null; confirmaExcluir = false; verTodos = false;
  $('formTitle').textContent = 'Novo trabalho'; $('salvar').textContent = 'Registrar';
  $('cancelar').hidden = true; $('excluir').hidden = true; $('excluir').textContent = 'Excluir';
  $('f-valor').value = ''; $('f-local').value = ''; $('f-obs').value = ''; $('f-pago').checked = true;
  const sel = ano+'-'+pad(mes+1);
  $('f-data').value = hoje().slice(0,7) === sel ? hoje() : sel+'-01';
  $('q-fiz').checked = true; ajustarQuando();
}
function editar(r){
  editId = r.id; confirmaExcluir = false;
  $('formTitle').textContent = 'Editar trabalho'; $('salvar').textContent = 'Salvar alteração';
  $('cancelar').hidden = false; $('excluir').hidden = false; $('excluir').textContent = 'Excluir';
  $('t-'+(r.tipo==='manicure'?'manicure':'faxina')).checked = true;
  $('f-data').value = r.data; $('f-valor').value = valorTexto(r.valor||0);
  $('f-local').value = r.local||''; $('f-obs').value = r.obs||''; $('f-pago').checked = !!r.pago;
  (status(r) === 'agendado' ? $('q-vou') : $('q-fiz')).checked = true; ajustarQuando();
  aviso(status(r) === 'nao_feito' ? 'Este trabalho está como "não fiz". Se salvar, ele volta a contar como feito ou marcado.' : ''); renderClientes();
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
    status: $('q-vou').checked ? 'agendado' : 'feito',
  };
  dados.pago = dados.status === 'feito' && $('f-pago').checked;
  const era = editId;
  backend.salvar(editId, dados);
  const [y,mo] = data.split('-').map(Number); ano = y; mes = mo-1;
  diaSel = data; limpar(); render();
  aviso(era ? 'Alteração salva.' : dados.status === 'agendado'
    ? 'Marcado para '+dataCurta(data)+'. No dia, o app pede para você confirmar.'
    : 'Registrado: '+money(valor)+'.', true);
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
  mostrarNome(u.nome || nomePadrao(u.email)); mostrar('telaApp'); limpar(); render();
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
  $('e-senha').value = '';
  msgEm('msgEntrar','');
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
  // Quando uma versão nova do app é publicada, recarrega uma vez para usá-la.
  const tinhaVersao = !!navigator.serviceWorker.controller;
  let recarregou = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if(!tinhaVersao || recarregou) return;
    recarregou = true; location.reload();
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(e => console.warn('SW', e)));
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
