'use strict';
// Salvar a luta do Mestre (fila, inimigos, ausentes e Bestiário) em config/combat_state.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).
//
// Funciona como a sincronização das fichas (ver o topo de nuvem.js):
//  - combatBase é a luta como estava na última vez que a tela e a nuvem concordaram.
//  - Salvar junta só o que mudou aqui com o que está na nuvem AGORA, numa transação. PV, PP, Escudo
//    e Postura vão como diferença: dois aparelhos do Mestre somam, em vez de um apagar o outro.
//  - Antes de a luta chegar da nuvem, a referência é uma luta vazia: o que for criado cedo demais
//    é somado à luta verdadeira, nunca gravado por cima dela.
//  - O que ainda não foi salvo fica guardado neste aparelho e volta depois de recarregar a página.
//  - A vez que os jogadores veem (config/settings) é publicada na mesma transação.

const COMBAT_DRAFT_KEY = 'jornada_rpg_luta';
const COMBAT_FIELDS = ['initiativeState', 'masterNpcs', 'absentPlayers', 'bestiary'];
const GUARD_BROKEN_STATUS = 'Guarda Quebrada (Vulnerável)';

let combatBase = null;        // null = o Mestre não está com o painel aberto
let combatLoaded = false;     // a luta já chegou da nuvem?
let combatSession = 0;        // muda ao entrar e ao sair: uma resposta atrasada não mexe na sessão nova
let combatSaving = false;
let combatWaiting = null;     // o que chegou da nuvem no meio de um salvamento
let combatUnconfirmed = [];   // enviados e ainda sem resposta: { id, base, sent } (como nas fichas)
let combatWarnTimer = null;
let combatRetryTimer = null;

// ================= LUTA EM FORMATO PADRÃO =================
function canonCombat(raw) {
    raw = cloneData(raw);
    const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
    const st = raw.initiativeState || {};
    const items = withItemIds(list(st.list), 'i-antigo');
    const started = items.length > 0 && isCombatStarted({ turnIndex: 0, ...st });
    return {
        initiativeState: {
            round: started ? st.round || 1 : 1,
            turnIndex: started ? Math.min(toInt(st.turnIndex), items.length - 1) : 0,
            started,
            list: items
        },
        masterNpcs: withItemIds(list(raw.masterNpcs), 'n-antigo').map(normalizeNpc),
        absentPlayers: list(raw.absentPlayers),
        bestiary: withItemIds(list(raw.bestiary), 'b-antigo')
            .map(b => ({ ...b, abilities: withItemIds(list(b.abilities), 'a-antigo'), weaknesses: list(b.weaknesses), resistances: list(b.resistances) }))
    };
}

// O que está na tela agora.
const readCombat = () => canonCombat({
    initiativeState: window.initiativeState,
    masterNpcs: window.masterNpcs,
    absentPlayers: window.absentPlayers,
    bestiary: window.masterBestiary
});

const isCombatUnsaved = () => !!combatBase && !deepEqual(readCombat(), combatBase);

// ================= JUNTAR DOIS APARELHOS DO MESTRE =================
// base = como era; local = como está aqui; cloud = como está na nuvem (igual a mergeField, em nuvem.js).
function mergeMonster(base, local, cloud) {
    const out = mergeObject(base, local, cloud);
    if (!base) return out;
    out.abilities = mergeList(base.abilities, local.abilities, cloud.abilities, mergeObject);
    if (base.attrs) out.attrs = mergeObject(base.attrs, local.attrs, cloud.attrs);
    ['weaknesses', 'resistances'].forEach(f => { out[f] = mergeSet(base[f], local[f], cloud[f]); });
    return out;
}

function mergeNpc(base, local, cloud) {
    const out = mergeMonster(base, local, cloud);
    if (!base) return out;
    const sum = (f) => Math.max(0, toInt(cloud[f]) + toInt(local[f]) - toInt(base[f]));
    ['pv', 'pp', 'shield'].forEach(f => { out[f] = sum(f); });
    out.pv = Math.max(0, out.pv - lostOverShield(base.shield, local.shield, cloud.shield));
    out.posture = Math.min(sum('posture'), out.maxPosture);
    out.statuses = mergeSet(base.statuses, local.statuses, cloud.statuses);
    // Um golpe em cada aparelho pode quebrar a guarda sem nenhum dos dois ter visto.
    const broken = out.maxPosture > 0 && out.posture === 0;
    if (broken && !local.guardBroken && !cloud.guardBroken && !out.statuses.includes(GUARD_BROKEN_STATUS)) {
        out.statuses.push(GUARD_BROKEN_STATUS);
    }
    out.guardBroken = broken;
    return out;
}

const idsOf = (list) => list.map(x => x.id);

// A ordem da fila: a deste aparelho se ela mudou aqui, senão a da nuvem. Quem só está na outra
// fila entra logo depois de quem estava antes dele nela.
function mergeOrder(items, base, local, cloud) {
    const order = (list) => idsOf(list).filter(id => idsOf(base).includes(id));
    const inBoth = (list) => order(list).filter(id => idsOf(local).includes(id) && idsOf(cloud).includes(id));
    const useLocal = deepEqual(idsOf(cloud), idsOf(base)) || !deepEqual(inBoth(local), inBoth(base));
    const [lead, other] = useLocal ? [local, cloud] : [cloud, local];
    const byId = new Map(items.map(x => [x.id, x]));
    const out = idsOf(lead).filter(id => byId.has(id));
    idsOf(other).forEach((id, i, all) => {
        if (!byId.has(id) || out.includes(id)) return;
        const before = all.slice(0, i).reverse().find(x => out.includes(x));
        const isAheadOfSomeone = all.slice(i).some(x => out.includes(x));
        out.splice(before !== undefined ? out.indexOf(before) + 1 : isAheadOfSomeone ? 0 : out.length, 0, id);
    });
    return out.map(id => byId.get(id));
}

function mergeInitiative(base, local, cloud) {
    const turnOf = (st) => ({ started: st.started, round: st.round, id: st.started ? st.list[st.turnIndex].id : '' });
    const [b, l, c] = [base, local, cloud].map(turnOf);
    // Os dois passaram a vez ao mesmo tempo: vale a que os jogadores já estão vendo (não pula ninguém).
    const turn = deepEqual(l, b) || !deepEqual(c, b) ? c : l;
    const seen = new Set();
    const list = mergeOrder(mergeList(base.list, local.list, cloud.list, mergeObject), base.list, local.list, cloud.list)
        .filter(item => { // "+ Puxar Jogadores" nos dois aparelhos: cada ficha entra uma vez só
            if (!item.charId) return true;
            const isNew = !seen.has(item.charId);
            seen.add(item.charId);
            return isNew;
        });
    if (!turn.started || !list.length) return { round: 1, turnIndex: 0, started: false, list };
    // Quem estava na vez pode ter saído da fila: passa para o próximo que ainda está nela.
    const source = turn === c ? cloud : local;
    const upNext = [...source.list.slice(source.turnIndex), ...source.list.slice(0, source.turnIndex)];
    const current = upNext.find(x => list.some(y => y.id === x.id));
    return { round: turn.round, turnIndex: current ? idsOf(list).indexOf(current.id) : 0, started: true, list };
}

function mergeCombat(base, local, cloud) {
    const mergers = {
        initiativeState: mergeInitiative,
        masterNpcs: (b, l, c) => mergeList(b, l, c, mergeNpc),
        absentPlayers: mergeSet,
        bestiary: (b, l, c) => mergeList(b, l, c, mergeMonster)
    };
    const out = {};
    COMBAT_FIELDS.forEach(f => {
        out[f] = deepEqual(local[f], base[f]) ? cloud[f]
            : deepEqual(cloud[f], base[f]) ? local[f]
            : mergers[f](base[f], local[f], cloud[f]);
    });
    return cloneData(out);
}

// ================= RECEBER =================
function subscribeMasterCombatState() {
    if (combatStateUnsubscribe) return;
    openCombat();
    combatStateUnsubscribe = onSnapshot(doc(db, 'config', 'combat_state'), (snap) => {
        if (!snap.exists() && snap.metadata.fromCache) return; // sem internet: ainda não dá para saber
        receiveCombat(snap.exists() ? snap.data() : {});
    }, (e) => console.error('Erro ao ouvir estado de combate:', e));
}

function receiveCombat(raw) {
    if (!combatBase) return;
    if (combatSaving) { combatWaiting = raw; return; }
    const base = combatBaseFor(raw, combatBase);
    const i = lastArrived(raw, combatUnconfirmed);
    if (i >= 0) {
        const done = combatUnconfirmed[i];
        combatUnconfirmed = combatUnconfirmed.slice(i + 1).map(s => ({ ...s, base: mergeCombat(done.base, done.sent, s.base) }));
    }
    const first = !combatLoaded;
    combatLoaded = true;
    applyCombat(canonCombat(raw), base, first);
    saveMasterCombatState(); // o que ainda estiver pendente (ou limpa o rascunho)
}

// Se um salvamento sem resposta já está na nuvem, ele deixa de ser uma mudança pendente.
function combatBaseFor(raw, base) {
    const i = lastArrived(raw, combatUnconfirmed);
    return i < 0 ? base : mergeCombat(combatUnconfirmed[i].base, combatUnconfirmed[i].sent, base);
}

function applyCombat(cloud, base, forceRender = false) {
    const local = readCombat();
    const merged = mergeCombat(base, local, cloud);
    combatBase = cloud;
    // Eco das próprias mudanças: a tela já está certa, e redesenhar tiraria o cursor do campo.
    if (forceRender || !deepEqual(merged, local)) showCombat(merged);
}

function showCombat(state) {
    window.initiativeState = state.initiativeState;
    window.masterNpcs = state.masterNpcs;
    window.absentPlayers = state.absentPlayers;
    window.masterBestiary = state.bestiary;
    keepFocus(document.getElementById('master-initiative-list'), renderInitiativeList);
    keepFocus(document.getElementById('master-npcs-list'), renderMasterNpcsList);
    if (isMasterSession) renderMasterPlayersList();
    renderBestiary();
}

// Aviso no lugar de uma lista vazia.
function emptyCombatText(text) {
    return !isMasterSession ? 'Entre como Mestre para ver.' : combatLoaded ? text : 'Carregando a luta...';
}

// Ações que dependem de ver a fila de verdade.
function requireCombatLoaded() {
    if (!requireMaster()) return false;
    if (!combatLoaded) showToast('A luta ainda está carregando. Espere um instante.', 'error');
    return combatLoaded;
}

// ================= SALVAR =================
// Chamado depois de qualquer mudança na luta. Um salvamento de cada vez; o que mudar no meio vai no próximo.
async function saveMasterCombatState() {
    if (!isMasterSession || !combatBase) return;
    keepCombatDraft();
    if (!isCombatUnsaved()) { stopCombatWarning(); return; }
    if (!combatWarnTimer) combatWarnTimer = setTimeout(() => setSaveAlert('combate', '▲ Combate não salvo · tentando de novo'), 6000);
    if (!combatLoaded || combatSaving) return; // continua quando a luta chegar, ou no fim do salvamento atual

    const session = combatSession;
    let failure = null;
    clearTimeout(combatRetryTimer);
    combatSaving = true;
    try {
        while (session === combatSession && isCombatUnsaved()) await sendCombat(session);
    } catch (e) {
        failure = e;
    }
    combatSaving = false;
    const waiting = combatWaiting;
    combatWaiting = null;
    if (session !== combatSession) { saveMasterCombatState(); return; }
    if (failure) {
        console.error('Erro ao salvar a luta:', failure);
        const denied = failure.code === 'permission-denied';
        setSaveAlert('combate', denied ? '▲ Combate não salvo · saia e entre de novo como Mestre' : '▲ Combate não salvo · tentando de novo');
        if (!denied) combatRetryTimer = setTimeout(saveMasterCombatState, 5000);
    } else {
        stopCombatWarning();
        keepCombatDraft();
    }
    if (waiting) receiveCombat(waiting);
}

async function sendCombat(session) {
    const sent = readCombat();
    // Anotado antes de enviar. Repetir exatamente o mesmo envio usa o mesmo código.
    let save = combatUnconfirmed[combatUnconfirmed.length - 1];
    const repeated = !!save && deepEqual(save.sent, sent) && deepEqual(save.base, combatBase);
    if (!repeated) {
        save = { id: newSaveId('c'), base: combatBase, sent };
        combatUnconfirmed = combatUnconfirmed.concat(save).slice(-10);
        keepCombatDraft();
    }
    const attempt = { sent: false };
    let cloud;
    try {
        cloud = await changeCombat(save, combatBase, attempt);
    } catch (e) {
        // Falhou antes de sair do aparelho: com certeza não chegou, não precisa ficar anotado.
        if (!attempt.sent && !repeated) combatUnconfirmed = combatUnconfirmed.filter(s => s !== save);
        throw e;
    }
    if (session !== combatSession) return;
    combatUnconfirmed = [];
    // Chegou no meio, mas é de antes deste salvamento: a versão nova já vem aí.
    if (combatWaiting && attempt.sent && !savedIds(combatWaiting).includes(save.id)) combatWaiting = null;
    applyCombat(cloud, sent);
}

function changeCombat(save, base, attempt) {
    return runTransaction(db, async (tx) => {
        const ref = doc(db, 'config', 'combat_state');
        const settingsRef = doc(db, 'config', 'settings');
        const [snap, settings] = await Promise.all([tx.get(ref), tx.get(settingsRef)]);
        const raw = snap.exists() ? snap.data() : {};
        const current = canonCombat(raw);
        if (savedIds(raw).includes(save.id)) return current; // já tinha chegado
        const result = mergeCombat(combatBaseFor(raw, base), save.sent, current);

        const updates = {};
        COMBAT_FIELDS.forEach(f => { if (!deepEqual(result[f], current[f])) updates[f] = result[f]; });
        if (!Object.keys(updates).length) return current;
        updates.saveIds = addSaveId(raw, save.id);
        if (snap.exists()) tx.update(ref, updates); else tx.set(ref, updates);

        const turn = turnToPublish(result.initiativeState, settings.exists() ? settings.data().combatTurn : null);
        if (turn !== undefined) {
            if (settings.exists()) tx.update(settingsRef, { combatTurn: turn }); else tx.set(settingsRef, { combatTurn: turn });
        }
        attempt.sent = true;
        return result;
    });
}

function stopCombatWarning() {
    clearTimeout(combatWarnTimer);
    clearTimeout(combatRetryTimer);
    combatWarnTimer = combatRetryTimer = null;
    setSaveAlert('combate', '');
}

window.addEventListener('online', () => { if (combatRetryTimer) saveMasterCombatState(); });
// O texto digitado espera um pouco antes de salvar: se a pessoa trocar de aba ou o celular fechar, salva já.
document.addEventListener('visibilitychange', () => { if (document.hidden) saveMasterCombatState(); });

// ================= RASCUNHO NESTE APARELHO =================
function keepCombatDraft() {
    try {
        if (!isCombatUnsaved() && !combatUnconfirmed.length) { localStorage.removeItem(COMBAT_DRAFT_KEY); return; }
        const draft = { base: combatBase, local: readCombat() };
        try {
            localStorage.setItem(COMBAT_DRAFT_KEY, JSON.stringify({ ...draft, unconfirmed: combatUnconfirmed }));
        } catch (e) { // não coube no navegador: a luta em si é mais importante
            localStorage.setItem(COMBAT_DRAFT_KEY, JSON.stringify(draft));
        }
    } catch (e) {
        console.error('Não consegui guardar a luta neste aparelho:', e);
    }
}

// Entrou como Mestre: começa do que ficou sem salvar neste aparelho, ou de uma luta vazia.
function openCombat() {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(COMBAT_DRAFT_KEY)); } catch (e) { console.error('Rascunho da luta inválido:', e); }
    draft = draft && draft.base && draft.local ? draft : { base: {}, local: {} };
    combatSession++;
    combatLoaded = false;
    combatWaiting = null;
    combatBase = canonCombat(draft.base);
    combatUnconfirmed = (draft.unconfirmed || []).map(s => ({ id: s.id, base: canonCombat(s.base), sent: canonCombat(s.sent) }));
    showCombat(canonCombat(draft.local));
    if (isCombatUnsaved()) showToast('Recuperei mudanças da luta que não tinham sido salvas.', 'info');
}

// Saiu da conta: nada da luta fica na tela.
function closeCombat() {
    combatSession++;
    combatBase = null;
    combatLoaded = false;
    combatWaiting = null;
    combatUnconfirmed = [];
    stopCombatWarning();
    openMasterCards.clear();
    openMonsterSheets.clear();
    showCombat(canonCombat({}));
}
