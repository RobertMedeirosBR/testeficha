'use strict';
// Configurações globais e sincronização das fichas com a nuvem.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).
//
// Como a sincronização funciona:
//  - syncBase é a ficha como estava na última vez que a tela e a nuvem concordaram.
//    "Mudança pendente" = campo da tela diferente de syncBase.
//  - Salvar envia SÓ os campos pendentes, numa transação que lê a ficha atual antes.
//    PV, PP e Escudo vão como diferença (−130), para dois aparelhos somarem em vez de
//    um apagar o outro.
//  - O que chega da nuvem entra na tela sem pisar no que ainda está pendente.
//  - Uma ficha só é criada na nuvem pelo botão Salvar; digitar um ID nunca grava nada.

// ================= CONFIGURAÇÕES GLOBAIS =================
function loadGlobalSettings() {
    onSnapshot(doc(db, "config", "settings"), (docSnap) => {
        const data = docSnap.exists() ? docSnap.data() : {};
        window.currentGlobalMaxAttr = data.maxAttr !== undefined ? data.maxAttr : 5;
        window.currentGlobalMaxSkill = data.maxSkill !== undefined ? data.maxSkill : 20;
        applyLimitsToSheet();
        setPathColorsFromCloud(data.pathColors); // cores dos Caminhos (js/cores.js)
    }, (e) => console.error("Erro ao carregar configurações globais:", e));
}

// Limitar atributos/perícias na tela não é uma edição do jogador: não pode virar mudança pendente.
function applyLimitsToSheet() {
    if (lastCloud) applyCloudState(lastCloud);
    const before = pendingFields();
    updateLimitsUI();
    if (!syncBase) return;
    const after = readLocalState();
    for (const f of ['attrVigor', 'attrDestreza', 'attrMente', 'attrDeterminacao', 'skills']) {
        if (!before.includes(f)) syncBase[f] = after[f];
    }
}

// ================= FICHA EM FORMATO PADRÃO =================
const VITAL_FIELDS = ['currentPv', 'currentPp', 'currentShield'];
const VITAL_INPUTS = { currentPv: 'current-pv', currentPp: 'current-pp', currentShield: 'current-shield' };
const TEXT_INPUTS = {
    charName: 'char-name', playerName: 'player-name', charRace: 'char-race', charOrigin: 'char-origin',
    charLevel: 'char-level', notes: 'char-notes',
    attrVigor: 'attr-vigor', attrDestreza: 'attr-destreza', attrMente: 'attr-mente', attrDeterminacao: 'attr-determinacao'
};
// inventory, entityPath e charElement são espelhos (de inventoryItems e do kit ativo): ver mirrorFields.
const SYNC_FIELDS = [
    ...Object.keys(TEXT_INPUTS), ...VITAL_FIELDS,
    'charPortrait', 'pinHash', 'statusEffects', 'skills', 'kits', 'activeKitId', 'kitLibraryUnlocked',
    'rollHistory', 'inventoryItems'
];

const cloneData = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const toInt = (v) => parseInt(v, 10) || 0;

function deepEqual(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

function sameField(field, a, b) {
    return VITAL_FIELDS.includes(field) ? toInt(a) === toInt(b) : deepEqual(a, b);
}

// Deixa qualquer ficha (antiga, importada ou da nuvem) completa e sempre no mesmo formato.
function canonFicha(raw) {
    raw = raw && typeof raw === 'object' ? cloneData(raw) : {};
    const legacyPath = window.entityPathsData[raw.entityPath] ? raw.entityPath : 'A Guerra';
    const legacyElement = window.elementsData[raw.charElement] ? raw.charElement : 'Físico';
    const rawKits = Array.isArray(raw.kits) && raw.kits.length
        ? raw.kits
        : [{ ...(raw.kit || {}), path: legacyPath, element: legacyElement }];
    // IDs fixos para kits antigos sem id: senão cada leitura pareceria uma mudança.
    const kits = rawKits.map((k, i) => normalizeKit({ ...k, id: (k && k.id) || `k-antigo-${i}` }, legacyPath, legacyElement));
    const active = kits.find(k => k.id === raw.activeKitId) || kits[0];

    const text = (v) => (v === undefined || v === null ? '' : String(v));
    const attr = (v) => String(parseAttrValue(v !== undefined ? v : '1'));
    const out = {
        charName: text(raw.charName), playerName: text(raw.playerName), charRace: text(raw.charRace),
        charOrigin: text(raw.charOrigin), charLevel: text(raw.charLevel) || '1', notes: text(raw.notes),
        attrVigor: attr(raw.attrVigor), attrDestreza: attr(raw.attrDestreza),
        attrMente: attr(raw.attrMente), attrDeterminacao: attr(raw.attrDeterminacao),
        charPortrait: isImageSource(raw.charPortrait) ? raw.charPortrait : '',
        pinHash: typeof raw.pinHash === 'string' ? raw.pinHash : '',
        statusEffects: Array.isArray(raw.statusEffects) ? raw.statusEffects.map(String) : [],
        kits, activeKitId: active.id,
        kitLibraryUnlocked: !!raw.kitLibraryUnlocked,
        rollHistory: Array.isArray(raw.rollHistory) ? raw.rollHistory.slice(0, ROLL_HISTORY_LIMIT) : [],
        inventoryItems: (Array.isArray(raw.inventoryItems) ? raw.inventoryItems.map(normalizeInventoryItem) : inventoryFromLegacyText(raw.inventory))
            .filter(i => i.name.trim() || i.desc.trim()),
        skills: {}
    };
    Object.values(window.skillsConfig).flat().forEach(skill => {
        const id = getSafeSkillId(skill);
        out.skills[id] = toInt(raw.skills && raw.skills[id]);
    });
    const max = calculateMaxVitalsForData(out.charLevel, active.path, out.attrVigor, out.attrMente);
    out.currentPv = String(raw.currentPv !== undefined ? toInt(raw.currentPv) : max.maxPv);
    out.currentPp = String(raw.currentPp !== undefined ? toInt(raw.currentPp) : max.maxPp);
    out.currentShield = String(toInt(raw.currentShield));
    return { ...out, ...mirrorFields(out) };
}

// Campos repetidos, que o painel do Mestre e fichas antigas leem.
function mirrorFields(ficha) {
    const active = ficha.kits.find(k => k.id === ficha.activeKitId) || ficha.kits[0];
    return { inventory: inventoryToText(ficha.inventoryItems), entityPath: active.path, charElement: active.element };
}

// O que está na tela agora. PV/PP/Escudo em branco (a pessoa está apagando para digitar
// outro número) contam como "sem mudança" até haver um número.
function readLocalState() {
    const data = cloneData(getCharacterData());
    VITAL_FIELDS.forEach(f => {
        data[f] = data[f] === '' ? (syncBase ? syncBase[f] : '0') : String(toInt(data[f]));
    });
    return data;
}

function pendingFields(local = readLocalState()) {
    return syncBase ? SYNC_FIELDS.filter(f => !sameField(f, local[f], syncBase[f])) : [];
}

// ================= JUNTAR MUDANÇAS DE DOIS APARELHOS =================
// base = como era; local = como está aqui; cloud = como está na nuvem.
function mergeObject(base, local, cloud) {
    const out = { ...cloud };
    for (const k of Object.keys(local)) {
        if (!base || !deepEqual(local[k], base[k])) out[k] = local[k];
    }
    return out;
}

function mergeKits(base, local, cloud) {
    const byId = (list) => new Map(list.map(k => [k.id, k]));
    const b = byId(base), l = byId(local), c = byId(cloud);
    const out = [];
    cloud.forEach(k => {
        if (l.has(k.id)) out.push(mergeObject(b.get(k.id), l.get(k.id), k));
        else if (!b.has(k.id)) out.push(k); // criado em outro aparelho
        // senão: apagado aqui
    });
    local.forEach(k => {
        // criado aqui, ou apagado em outro aparelho mas editado aqui
        if (!c.has(k.id) && (!b.has(k.id) || !deepEqual(k, b.get(k.id)))) out.push(k);
    });
    return out.length ? out : cloud;
}

function mergeField(field, base, local, cloud) {
    if (sameField(field, local, base)) return cloud;
    if (sameField(field, cloud, base)) return local;
    if (VITAL_FIELDS.includes(field)) return String(Math.max(0, toInt(cloud) + toInt(local) - toInt(base)));
    if (field === 'skills') return mergeObject(base, local, cloud);
    if (field === 'kits') return mergeKits(base, local, cloud);
    if (field === 'statusEffects') {
        const kept = cloud.filter(s => local.includes(s) || !base.includes(s));
        return kept.concat(local.filter(s => !base.includes(s) && !kept.includes(s)));
    }
    if (field === 'rollHistory' && local.length) {
        const isNew = (r) => !base.some(x => deepEqual(x, r)) && !cloud.some(x => deepEqual(x, r));
        return local.filter(isNew).concat(cloud).sort((a, b) => b.timestamp - a.timestamp).slice(0, ROLL_HISTORY_LIMIT);
    }
    return local; // texto mudado nos dois ao mesmo tempo: fica o deste aparelho
}

// Dois danos ao mesmo tempo contando com o mesmo Escudo: o que ele não aguentou vai para o PV.
function shieldOverflow(base, local, cloud) {
    const f = 'currentShield';
    const lostHere = toInt(base[f]) - toInt(local[f]);
    const lostThere = toInt(base[f]) - toInt(cloud[f]);
    return lostHere > 0 && lostThere > 0 ? Math.max(0, lostHere - toInt(cloud[f])) : 0;
}

// ================= ESTADO DA SINCRONIZAÇÃO =================
let syncBase = null;         // ver o topo do arquivo
let lastCloud = null;        // última ficha recebida da nuvem (null = ainda não conectou)
let saveChain = Promise.resolve(true); // um salvamento de cada vez
let savingNow = false;
let snapshotWhileSaving = null;
let retryDelay = 0;
// Salvamentos que deram erro de rede ({ id, sent }). O servidor pode ter gravado mesmo sem a
// resposta chegar; pelo lastSaveId da ficha dá para saber, e não descontar o mesmo dano duas vezes.
let unconfirmedSaves = [];

// Referência certa para comparar com a ficha que veio da nuvem (raw).
function baseFor(raw, base) {
    const arrived = unconfirmedSaves.find(s => s.id === raw.lastSaveId);
    return arrived ? arrived.sent : base;
}

// Recebe a ficha da nuvem na tela (ao vivo ou ao conectar).
function receiveCloudData(raw) {
    const base = baseFor(raw, syncBase);
    if (base !== syncBase) unconfirmedSaves = []; // confirmado: não contar de novo no próximo aviso
    applyCloudState(canonFicha(raw), base);
}

function setSaveStatus(status) {
    const el = document.getElementById('cloud-dirty-indicator');
    if (!el) return;
    const texts = { saving: '● Salvando...', error: '▲ Não salvo · tentando de novo', stopped: '▲ Não salvo' };
    el.classList.toggle('hidden', !texts[status]);
    el.classList.toggle('flex', !!texts[status]);
    const failed = status === 'error' || status === 'stopped';
    el.classList.toggle('save-error', failed);
    if (texts[status]) el.textContent = texts[status];
    setLiveIndicator(!failed && !!charRealtimeUnsubscribe); // "Ao Vivo" ao lado de "Não salvo" confundiria
}

function setLiveIndicator(on) {
    const el = document.getElementById('live-sync-indicator');
    if (!el) return;
    el.classList.toggle('hidden', !on);
    el.classList.toggle('flex', on);
}

function stopRealtime() {
    if (charRealtimeUnsubscribe) charRealtimeUnsubscribe();
    charRealtimeUnsubscribe = null;
    snapshotWhileSaving = null;
    setLiveIndicator(false);
}

// Desliga a ficha da tela da nuvem (ficha nova, importada ou apagada).
function unlinkFicha() {
    clearTimeout(cloudAutoSaveTimer);
    cloudAutoSaveTimer = null;
    stopRealtime();
    window.cloudLinkedId = '';
    syncBase = null;
    lastCloud = null;
    retryDelay = 0;
    unconfirmedSaves = [];
    setSaveStatus('');
}

// Põe na tela uma ficha que veio da nuvem, substituindo tudo.
function showCloudFicha(charId, cloud) {
    unlinkFicha();
    loadCharacterData(cloud);
    document.getElementById('char-id').value = charId;
    window.cloudLinkedId = charId;
    syncBase = readLocalState();
    lastCloud = cloud;
    subscribeToCharacterRealtime(charId);
    updatePinUI();
    autoSaveLocal();
}

// Junta o que veio da nuvem com o que está na tela.
function applyCloudState(cloud, base = syncBase) {
    const local = readLocalState();
    const merged = {}, changed = new Set(), pending = new Set();
    for (const f of SYNC_FIELDS) {
        if (!sameField(f, local[f], base[f])) pending.add(f);
        merged[f] = mergeField(f, base[f], local[f], cloud[f]);
        // Alguém está digitando este PV/PP agora: vale o número que a pessoa terminar de digitar.
        const typing = VITAL_INPUTS[f] && pending.has(f) && document.activeElement === document.getElementById(VITAL_INPUTS[f]);
        if (!typing && !sameField(f, merged[f], local[f])) changed.add(f);
    }
    if (!merged.kits.some(k => k.id === merged.activeKitId)) {
        merged.activeKitId = merged.kits[0].id;
        changed.add('activeKitId');
    }
    const overflow = shieldOverflow(base, local, cloud);
    if (overflow) {
        merged.currentPv = String(Math.max(0, toInt(merged.currentPv) - overflow));
        changed.add('currentPv');
        pending.add('currentPv');
    }
    lastCloud = cloud;
    if (changed.size) applyFieldsToScreen(merged, changed);
    const after = readLocalState();
    const next = {};
    for (const f of SYNC_FIELDS) next[f] = cloneData(pending.has(f) ? cloud[f] : after[f]);
    syncBase = next;
    autoSaveLocal();
}

function applyFieldsToScreen(ficha, changed) {
    const has = (...fields) => fields.some(f => changed.has(f));
    for (const [f, id] of Object.entries({ ...TEXT_INPUTS, ...VITAL_INPUTS })) {
        if (changed.has(f)) document.getElementById(id).value = ficha[f];
    }
    if (has('charPortrait')) setPortraitSource(ficha.charPortrait);
    if (has('pinHash')) window.currentPinHash = ficha.pinHash;
    if (has('kits', 'activeKitId')) {
        loadKitLibraryFromData(cloneData(ficha));
        applyActiveKitToSheet();
        if (window.isEditingKit) renderKitEditorInputs();
    }
    if (has('kitLibraryUnlocked')) window.kitLibraryUnlocked = ficha.kitLibraryUnlocked;
    if (has('statusEffects')) { window.activeStatusEffects = [...ficha.statusEffects]; renderStatusEffects(); }
    if (has('rollHistory')) { window.rollHistory = cloneData(ficha.rollHistory); renderRollHistory(); }
    if (has('inventoryItems')) { window.inventoryItems = cloneData(ficha.inventoryItems); renderInventory(); syncInventoryMirror(); }
    if (has('skills')) {
        for (const [id, v] of Object.entries(ficha.skills)) {
            const input = document.getElementById(id);
            if (input) input.value = v;
        }
    }
    validateAttributes(); // também recalcula PV/PP máximos
    validateSkills();
    updateElementInfoUI();
    updateVitalProgressBars();
    renderKitLibrary();
    renderKitShowroom();
    updatePinUI();
}

// ================= AO VIVO =================
function subscribeToCharacterRealtime(charId) {
    stopRealtime();
    if (!charId) return;
    setLiveIndicator(!retryDelay);
    charRealtimeUnsubscribe = onSnapshot(doc(db, "characters", charId), (snap) => {
        if (window.cloudLinkedId !== charId) return;
        if (savingNow) { snapshotWhileSaving = snap; return; } // tratado no fim do salvamento
        receiveSnapshot(snap);
    }, (e) => {
        console.error("Erro na sincronização ao vivo da ficha:", e);
        setLiveIndicator(false);
    });
}

function receiveSnapshot(snap) {
    if (!snap.exists()) {
        if (!snap.metadata.fromCache) fichaWasDeleted();
        return;
    }
    receiveCloudData(snap.data());
}

function fichaWasDeleted() {
    const id = window.cloudLinkedId;
    unlinkFicha();
    updatePinUI();
    autoSaveLocal();
    showToast(`A ficha '${id}' não existe mais na nuvem. Ela continua na tela; clique em Salvar para criá-la de novo.`, "error");
}

// ================= RASCUNHO NESTE APARELHO =================
window.autoSaveLocal = function() {
    try {
        const draft = getCharacterData();
        draft.charId = document.getElementById('char-id').value.trim();
        draft.cloudLinkedId = window.cloudLinkedId || ''; // para não "adotar" um ID que foi só digitado
        draft.syncBase = syncBase; // para saber, ao reabrir, o que ainda não tinha sido salvo
        localStorage.setItem('jornada_rpg_draft', JSON.stringify(draft));
    } catch (e) {
        console.error("Erro no auto-save local:", e);
    }
};

async function restoreLocalDraft() {
    const raw = localStorage.getItem('jornada_rpg_draft');
    let draft;
    try { draft = raw && JSON.parse(raw); } catch (e) { console.error("Rascunho local inválido:", e); }
    if (!draft) return;

    document.getElementById('char-id').value = draft.charId || '';
    loadCharacterData(draft);
    // Rascunhos antigos (sem cloudLinkedId) já salvavam nesse ID; os novos dizem se estão ligados.
    const linked = draft.cloudLinkedId === undefined ? (draft.charId || '') : draft.cloudLinkedId;
    window.cloudLinkedId = linked && isValidCharId(linked) && linked === draft.charId ? linked : '';
    syncBase = window.cloudLinkedId && draft.syncBase ? draft.syncBase : null;
    // Rascunho da versão antiga do site: não dá para saber o que faltou salvar. Vale a nuvem,
    // e o rascunho fica guardado à parte.
    if (window.cloudLinkedId && !syncBase) {
        try { localStorage.setItem('jornada_rpg_draft_antigo', raw); } catch (e) { console.error(e); }
    }
    updatePinUI();
    if (window.cloudLinkedId && !(await connectToCloud())) scheduleRetry();
}

// Busca na nuvem a ficha ligada e junta com a tela. Devolve false se não conseguiu.
async function connectToCloud() {
    const charId = window.cloudLinkedId;
    let snap;
    try {
        snap = await getDoc(doc(db, "characters", charId));
    } catch (e) {
        console.error("Sem acesso à ficha na nuvem:", e);
        return false;
    }
    if (window.cloudLinkedId !== charId) return true; // trocou de ficha enquanto esperava
    if (!snap.exists()) { fichaWasDeleted(); return true; }
    if (!syncBase) {
        showCloudFicha(charId, canonFicha(snap.data()));
        return true;
    }
    receiveCloudData(snap.data());
    subscribeToCharacterRealtime(charId);
    updatePinUI();
    if (pendingFields().length) scheduleCloudSave();
    else setSaveStatus('');
    return true;
}

// ================= SALVAR =================
window.markDirtyAndSave = function() {
    autoSaveLocal();
    // Só salva sozinha a ficha que está ligada à nuvem; ficha nova precisa do botão Salvar.
    if (window.cloudLinkedId && document.getElementById('char-id').value.trim() === window.cloudLinkedId) scheduleCloudSave();
};

function scheduleCloudSave(delay = 2000) {
    if (!retryDelay) setSaveStatus('saving');
    clearTimeout(cloudAutoSaveTimer);
    cloudAutoSaveTimer = setTimeout(() => {
        cloudAutoSaveTimer = null;
        saveToCloud(true);
    }, delay);
}

function scheduleRetry() {
    retryDelay = Math.min(30000, retryDelay ? retryDelay * 2 : 4000);
    setSaveStatus('error');
    scheduleCloudSave(retryDelay);
}

window.addEventListener('online', () => {
    if (window.cloudLinkedId && retryDelay) scheduleCloudSave(0);
});
// Fechou ou trocou de aba antes dos 2 segundos: salva já.
document.addEventListener('visibilitychange', () => {
    if (document.hidden && cloudAutoSaveTimer) scheduleCloudSave(0);
});

// Devolve true se a ficha ficou salva na nuvem.
window.saveToCloud = function(silent = false) {
    saveChain = saveChain.then(() => doSave(silent)).catch(e => { console.error(e); return false; });
    return saveChain;
};

async function doSave(silent) {
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) {
        if (!silent) showToast("Digite um ID de Personagem único para salvar na nuvem!", "error");
        return false;
    }
    if (!isValidCharId(charId)) {
        if (!silent) showToast("O ID só pode ter letras, números, espaços, - e _ (máx. 40).", "error");
        return false;
    }
    if (!isFichaUnlocked()) {
        warnLocked('Esta ficha é protegida por PIN. Desbloqueie no topo da ficha para salvar as mudanças.');
        return false;
    }
    if (window.cloudLinkedId !== charId) return silent ? false : createFichaInCloud(charId);

    if (!lastCloud) {
        if (!(await connectToCloud())) {
            scheduleRetry();
            if (!silent) showToast("Sem conexão com a nuvem. Vou tentar de novo sozinho.", "error");
            return false;
        }
        if (window.cloudLinkedId !== charId) return false;
    }

    const sent = readLocalState();
    if (!pendingFields(sent).length) {
        retryDelay = 0;
        setSaveStatus('');
        if (!silent) showToast(`Ficha '${charId}' já está salva na nuvem.`, "success");
        return true;
    }

    if (!retryDelay) setSaveStatus('saving');
    const saveId = randomImageId();
    let failure = null;
    savingNow = true;
    try {
        const cloud = await changeFicha(charId, (current, raw) => {
            const base = baseFor(raw, syncBase);
            // Alguém pôs ou trocou o PIN depois que esta ficha foi aberta aqui.
            if (!isMasterSession && current.pinHash && current.pinHash !== base.pinHash && current.pinHash !== getUnlockedMap()[charId]) {
                throw new Error('ficha-bloqueada');
            }
            const updates = { lastSaveId: saveId };
            SYNC_FIELDS.forEach(f => {
                if (!sameField(f, sent[f], base[f])) updates[f] = mergeField(f, base[f], sent[f], current[f]);
            });
            const overflow = shieldOverflow(base, sent, current);
            if (overflow) updates.currentPv = String(Math.max(0, toInt(updates.currentPv !== undefined ? updates.currentPv : current.currentPv) - overflow));
            if (updates.skills) updates.skills = { ...(raw.skills || {}), ...updates.skills };
            const result = { ...current, ...updates };
            if (!result.kits.some(k => k.id === result.activeKitId)) updates.activeKitId = result.activeKitId = result.kits[0].id;
            const mirrors = mirrorFields(result);
            if (updates.inventoryItems) updates.inventory = mirrors.inventory;
            if (updates.kits || updates.activeKitId) Object.assign(updates, { entityPath: mirrors.entityPath, charElement: mirrors.charElement });
            if (getFichaSizeBytes({ ...raw, ...updates }) > FICHA_MAX_BYTES) throw new Error('ficha-grande');
            return updates;
        });
        // A partir daqui a referência é o que foi enviado; o que mudou depois disso continua pendente.
        if (window.cloudLinkedId === charId) applyCloudState(cloud, sent);
        unconfirmedSaves = [];
    } catch (e) {
        failure = e;
        unconfirmedSaves.push({ id: saveId, sent });
    }
    savingNow = false;
    const waiting = snapshotWhileSaving;
    snapshotWhileSaving = null;

    if (failure && failure.message === 'ficha-apagada') {
        if (window.cloudLinkedId === charId) fichaWasDeleted();
        return false;
    }
    if (waiting && window.cloudLinkedId === charId) receiveSnapshot(waiting);
    if (failure) return handleSaveFailure(failure, silent);

    retryDelay = 0;
    setSaveStatus('');
    if (window.cloudLinkedId === charId && pendingFields().length) scheduleCloudSave();
    if (!silent) showToast(`Ficha '${charId}' salva na nuvem!`, "success");
    return true;
}

function handleSaveFailure(e, silent) {
    console.error("Erro ao salvar a ficha:", e);
    if (e.message === 'ficha-grande') {
        setSaveStatus('stopped');
        showToast("A ficha passou do limite de tamanho (~950 KB) e não foi salva. Remova uma imagem ou troque-a por um link.", "error");
    } else if (e.message === 'ficha-bloqueada') {
        setSaveStatus('stopped');
        warnLocked('Esta ficha ganhou um PIN em outro aparelho. Desbloqueie no topo da ficha para salvar as mudanças.');
    } else {
        if (!silent || !retryDelay) showToast("Não consegui salvar na nuvem. As mudanças estão guardadas neste aparelho e vou tentar de novo.", "error");
        scheduleRetry();
    }
    return false;
}

// Lê a ficha atual e grava só o que a função "change" devolver; se alguém gravar no meio, refaz a conta.
// Devolve a ficha como ficou na nuvem.
function changeFicha(charId, change) {
    return runTransaction(db, async (tx) => {
        const ref = doc(db, "characters", charId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('ficha-apagada');
        const raw = snap.data();
        const updates = cloneData(change(canonFicha(raw), raw)) || {};
        if (Object.keys(updates).length) tx.update(ref, updates);
        return canonFicha({ ...raw, ...updates });
    });
}

// Botão Salvar com um ID que ainda não é o desta ficha: cria, ou substitui só se confirmado.
async function createFichaInCloud(charId) {
    const ref = doc(db, "characters", charId);
    let other = null;
    try {
        const snap = await getDoc(ref);
        if (snap.exists()) other = snap.data();
    } catch (e) {
        console.error(e);
        showToast("Não consegui verificar o ID na nuvem. Confira a internet e tente de novo.", "error");
        return false;
    }
    if (other) {
        const who = `${other.charName || 'sem nome'}${other.playerName ? ', de ' + other.playerName : ''}`;
        if (other.pinHash && !isMasterSession && getUnlockedMap()[charId] !== other.pinHash) {
            warnLocked(`Já existe a ficha '${charId}' (${who}), protegida por PIN. Use "Abrir Ficha" ou escolha outro ID.`);
            return false;
        }
        const ok = await askConfirm(`Já existe a ficha '${charId}' (${who}). Substituir pela ficha que está na tela? A outra será apagada.`);
        if (!ok) return false;
    }
    const data = canonFicha(readLocalState());
    if (other) data.pinHash = other.pinHash || ''; // substituir o conteúdo não tira o PIN do dono
    if (getFichaSizeBytes(data) > FICHA_MAX_BYTES) return handleSaveFailure(new Error('ficha-grande'), false);
    try {
        await runTransaction(db, async (tx) => {
            if (!other && (await tx.get(ref)).exists()) throw new Error('id-ocupado');
            tx.set(ref, data);
        });
    } catch (e) {
        console.error(e);
        showToast(e.message === 'id-ocupado'
            ? `Alguém acabou de criar a ficha '${charId}'. Escolha outro ID.`
            : "Não consegui salvar na nuvem. Confira a internet e clique em Salvar de novo.", "error");
        return false;
    }
    if (data.pinHash) rememberUnlock(charId, data.pinHash);
    unlinkFicha();
    window.cloudLinkedId = charId;
    window.currentPinHash = data.pinHash;
    lastCloud = data;
    syncBase = {};
    SYNC_FIELDS.forEach(f => { syncBase[f] = cloneData(data[f]); });
    subscribeToCharacterRealtime(charId);
    updatePinUI();
    autoSaveLocal();
    if (pendingFields().length) scheduleCloudSave(); // mudou algo enquanto criava
    showToast(`Ficha '${charId}' salva na nuvem! Daqui em diante ela salva sozinha.`, "success");
    return true;
}

// ================= SAIR DA FICHA ATUAL =================
function screenHasContent() {
    const d = getCharacterData();
    return [d.charName, d.notes, d.inventory].some(v => v.trim()) || d.kits.some(k => k.skills.length || k.passives.length);
}

// Chamar antes de trocar a ficha da tela: salva o que falta e só pergunta se algo iria se perder.
async function confirmLeaveFicha() {
    if (window.cloudLinkedId) {
        if (syncBase && !pendingFields().length) return true;
        const sameId = document.getElementById('char-id').value.trim() === window.cloudLinkedId;
        if (sameId && await saveToCloud(true)) return true;
        return askConfirm(`As últimas mudanças da ficha '${window.cloudLinkedId}' ainda não foram salvas na nuvem. Continuar e perder essas mudanças?`);
    }
    if (!screenHasContent()) return true;
    return askConfirm('A ficha que está na tela só existe neste aparelho e vai ser substituída. Continuar mesmo assim?');
}

// ================= ABRIR / APAGAR =================
window.fetchAndLoadCharacterById = async function(charId, targetTab = 'player') {
    if (!(await confirmLeaveFicha())) return;
    let snap;
    try {
        snap = await getDoc(doc(db, "characters", charId));
    } catch (e) {
        console.error(e);
        showToast("Erro ao carregar ficha da nuvem.", "error");
        return;
    }
    if (!snap.exists()) {
        showToast("Nenhum personagem encontrado com este ID.", "error");
        return;
    }
    showCloudFicha(charId, canonFicha(snap.data()));
    switchTab(targetTab);
    showToast(`Ficha '${charId}' carregada e sincronizada ao vivo!`, "success");
};

window.deleteFromCloud = async function() {
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) {
        showToast("Abra a ficha que quer apagar.", "error");
        return;
    }
    // Só apaga a ficha que está aberta na tela (e desbloqueada, se tiver PIN).
    if (window.cloudLinkedId !== charId) {
        showToast(`Abra a ficha '${charId}' primeiro (botão "Abrir Ficha") para poder apagá-la.`, "error");
        return;
    }
    if (!isFichaUnlocked()) {
        showToast("Esta ficha é protegida por PIN. Desbloqueie para apagar.", "error");
        return;
    }
    const ok = await askConfirm(`Tem certeza que quer apagar '${charId}' permanentemente da nuvem?`);
    if (!ok) return;
    stopRealtime(); // para a própria exclusão não aparecer como "apagada por outro"
    try {
        await deleteDoc(doc(db, "characters", charId));
        showToast("Personagem apagado da nuvem.", "info");
        resetData(true);
    } catch (e) {
        console.error(e);
        subscribeToCharacterRealtime(charId);
        showToast("Erro ao apagar personagem.", "error");
    }
};
