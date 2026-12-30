'use strict';
// Login do Mestre (Firebase Auth) e validação do ID das fichas.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= AUTENTICAÇÃO (Firebase Auth) =================
// Jogadores não precisam de login: as fichas continuam abertas como sempre.
// Só o Mestre entra, com e-mail e senha. É Mestre quem tiver um documento em
// masters/{uid} no Firestore (criado manualmente no console do Firebase).
// As regras do Firestore (firestore.rules) protegem o painel do Mestre no servidor.
let isMasterSession = false;
let authReadyResolve;
const authReady = new Promise((resolve) => { authReadyResolve = resolve; });

async function checkIsMaster(user) {
    if (!user) return false;
    try {
        const snap = await getDoc(doc(db, "masters", user.uid));
        return snap.exists();
    } catch (e) {
        console.error("Erro ao verificar permissões de Mestre:", e);
        return false;
    }
}

// Ligado por inicio.js, depois de todos os arquivos carregarem.
function startAuthListener() {
    onAuthStateChanged(auth, async (user) => {
        isMasterSession = await checkIsMaster(user);
        updateMasterAuthUI(user);
        if (!user) closeMasterPanel(); // também quando saiu em outra aba
        renderKitLibrary();
        updatePinUI(); // o Mestre edita qualquer ficha, mesmo com PIN
        authReadyResolve();
    });
}

function updateMasterAuthUI(user) {
    const loggedOut = document.getElementById('master-auth-logged-out');
    const loggedIn = document.getElementById('master-auth-logged-in');
    const label = document.getElementById('master-auth-user');
    if (!loggedOut || !loggedIn) return;
    const showLoggedIn = !!user;
    loggedOut.classList.toggle('hidden', !!showLoggedIn);
    loggedIn.classList.toggle('hidden', !showLoggedIn);
    loggedIn.classList.toggle('flex', !!showLoggedIn);
    if (label && showLoggedIn) {
        label.textContent = isMasterSession
            ? `Mestre: ${user.email}`
            : `${user.email} (sem permissão de Mestre)`;
    }
}

function requireMaster() {
    if (isMasterSession) return true;
    showToast("Entre como Mestre primeiro!", "error");
    return false;
}

// Mesmo padrão que as regras do Firestore exigem (firestore.rules).
const CHAR_ID_PATTERN = /^[\p{L}\p{N} _-]{1,40}$/u;
function isValidCharId(id) {
    return typeof id === 'string' && CHAR_ID_PATTERN.test(id);
}

window.masterSignIn = async function() {
    const email = document.getElementById('master-email').value.trim();
    const pass = document.getElementById('master-pass').value;
    if (!email || !pass) {
        showToast("Preencha o e-mail e a senha do Mestre.", "error");
        return;
    }
    try {
        const cred = await signInWithEmailAndPassword(auth, email, pass);
        document.getElementById('master-pass').value = '';
        isMasterSession = await checkIsMaster(cred.user);
        updateMasterAuthUI(cred.user);
        if (!isMasterSession) {
            showToast("Esta conta não tem permissão de Mestre.", "error");
            return;
        }
        await masterLoadAllCloud();
    } catch (e) {
        console.error(e);
        showToast("E-mail ou senha incorretos.", "error");
    }
};

window.masterSignOut = async function() {
    if (isCombatUnsaved() && !(await askConfirm("A luta tem mudanças que ainda não foram salvas. Sair assim mesmo e perder essas mudanças?"))) return;
    closeMasterPanel();
    localStorage.removeItem(COMBAT_DRAFT_KEY); // o aparelho pode ser de um jogador
    await signOut(auth);
    showToast("Você saiu da conta de Mestre.", "info");
};

// Para de ouvir a nuvem e tira da tela tudo o que só o Mestre pode ver.
function closeMasterPanel() {
    [masterPlayersUnsubscribe, combatStateUnsubscribe, rollsUnsubscribe].forEach(fn => { if (fn) fn(); });
    masterPlayersUnsubscribe = combatStateUnsubscribe = rollsUnsubscribe = null;
    isMasterSession = false;
    window.importedPlayers = [];
    closeCombat();
    document.getElementById('master-players-list').innerHTML = '<p class="text-zinc-500 text-sm italic">Entre como Mestre para ver as fichas.</p>';
    renderAbsentPlayers();
    document.getElementById('master-roll-logs').innerHTML = '<p class="text-zinc-500 text-xs italic">Entre como Mestre para ver as rolagens em tempo real.</p>';
}
