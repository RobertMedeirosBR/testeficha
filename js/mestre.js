'use strict';
// Painel do Mestre: fichas ao vivo, iniciativa, inimigos/postura e feed de rolagens.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= MASTER FUNCTIONS & COMBAT TRACKER =================
window.masterLoadAllCloud = async function(silent = false) {
    await authReady;
    if (!requireMaster()) return;
    try {
        startMasterRealtimeFeed();
        subscribeMasterCombatState();

        const settingsRef = doc(db, "config", "settings");
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
            const sData = settingsSnap.data();
            // Remove a senha antiga em texto puro que ficava salva na nuvem.
            if (sData.masterPass !== undefined) {
                await updateDoc(settingsRef, { masterPass: deleteField() });
            }
            if (sData.maxAttr !== undefined) document.getElementById('master-max-attr').value = sData.maxAttr;
            if (sData.maxSkill !== undefined) document.getElementById('master-max-skill').value = sData.maxSkill;
        }

        if (masterPlayersUnsubscribe) masterPlayersUnsubscribe();
        masterPlayersUnsubscribe = onSnapshot(collection(db, "characters"), (querySnapshot) => {
            window.importedPlayers = [];
            querySnapshot.forEach((docSnap) => {
                let d = docSnap.data();
                d.firestoreId = docSnap.id;
                window.importedPlayers.push(d);
            });
            renderMasterPlayersList();
        }, (e) => console.error("Erro ao ouvir fichas dos jogadores:", e));

        if (!silent) showToast("Painel do Mestre autenticado e sincronizado em tempo real!", "success");
    } catch (e) {
        console.error(e);
        if (!silent) showToast("Erro ao carregar painel do mestre.", "error");
    }
};

function subscribeMasterCombatState() {
    if (combatStateUnsubscribe) return;
    const ref = doc(db, "config", "combat_state");
    combatStateUnsubscribe = onSnapshot(ref, (snap) => {
        // Eco das próprias gravações: a tela já está atualizada (e redesenhar tiraria o cursor do campo).
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
            const data = snap.data();
            // Com um salvamento ainda pendente, o que está na tela é mais novo que a nuvem.
            if (!isCombatUnsaved()) {
                if (data.initiativeState) window.initiativeState = data.initiativeState;
                if (Array.isArray(data.masterNpcs)) window.masterNpcs = data.masterNpcs;
                if (Array.isArray(data.absentPlayers)) window.absentPlayers = data.absentPlayers;
            }
            if (Array.isArray(data.bestiary)) window.masterBestiary = data.bestiary;
        }
        renderInitiativeList();
        renderMasterPlayersList();
        renderMasterNpcsList();
        renderBestiary();
    }, (e) => console.error("Erro ao ouvir estado de combate:", e));
}

// Inimigos e iniciativa. Sem internet o Firebase não dá erro, só fica esperando: por isso o aviso
// também aparece quando a confirmação demora.
let combatSaveSeq = 0;      // último salvamento pedido
let combatSaveDone = 0;     // último confirmado pela nuvem
let combatWarnTimer = null;
let combatRetryTimer = null;
const isCombatUnsaved = () => combatSaveDone < combatSaveSeq;

async function saveMasterCombatState() {
    if (!isMasterSession) return;
    const seq = ++combatSaveSeq;
    clearTimeout(combatRetryTimer);
    const warn = (text) => setSaveAlert('combate', text);
    if (!combatWarnTimer) combatWarnTimer = setTimeout(() => warn('▲ Combate não salvo · tentando de novo'), 6000);
    try {
        await Promise.all([
            publishCombatTurn(),
            setDoc(doc(db, "config", "combat_state"), {
                initiativeState: window.initiativeState,
                masterNpcs: window.masterNpcs,
                absentPlayers: window.absentPlayers
            }, { merge: true })
        ]);
        combatSaveDone = Math.max(combatSaveDone, seq);
        if (!isCombatUnsaved()) stopCombatWarning();
    } catch (e) {
        console.error("Erro ao salvar estado de combate:", e);
        if (seq !== combatSaveSeq || !isMasterSession) return; // já há um mais novo a caminho, ou saiu da conta
        if (e.code === 'permission-denied') {
            warn('▲ Combate não salvo · saia e entre de novo como Mestre');
            return;
        }
        warn('▲ Combate não salvo · tentando de novo');
        combatRetryTimer = setTimeout(saveMasterCombatState, 5000);
    }
}

function stopCombatWarning() {
    clearTimeout(combatWarnTimer);
    clearTimeout(combatRetryTimer);
    combatWarnTimer = combatRetryTimer = null;
    setSaveAlert('combate', '');
}

// Fechar ou recarregar agora perderia mudanças do Mestre: o navegador pergunta antes.
window.addEventListener('beforeunload', (e) => {
    if (isMasterSession && (isCombatUnsaved() || masterChangesWaiting > 0)) e.preventDefault();
});

window.updateMasterSettings = async function() {
    if (!requireMaster()) return;
    const maxAttr = parseInt(document.getElementById('master-max-attr').value, 10) || 5;
    const maxSkill = parseInt(document.getElementById('master-max-skill').value, 10) || 20;

    try {
        await setDoc(doc(db, "config", "settings"), { maxAttr, maxSkill }, { merge: true });
        showToast("Limites globais atualizados para todos os jogadores!", "success");
    } catch (e) {
        console.error(e);
        showToast("Erro ao salvar limites.", "error");
    }
};

window.masterDeleteCharacter = async function(charId) {
    if (!requireMaster()) return;
    const ok = await askConfirm(`Apagar a ficha '${charId}' permanentemente?`);
    if (ok) {
        try {
            await deleteDoc(doc(db, "characters", charId));
            showToast(`Ficha '${charId}' apagada.`, "info");
        } catch (e) {
            console.error(e);
            showToast("Erro ao apagar ficha.", "error");
        }
    }
};

// Liga ou desliga a Biblioteca de Formas (kits) para o jogador desta ficha.
window.masterToggleKitLibrary = async function(charId) {
    if (!requireMaster()) return;
    const playerObj = window.importedPlayers.find(p => p.firestoreId === charId);
    if (!playerObj) return;
    const unlock = !playerObj.kitLibraryUnlocked;
    try {
        await updateDoc(doc(db, "characters", charId), { kitLibraryUnlocked: unlock });
        showToast(unlock
            ? `Formas liberadas para '${charId}'. O jogador já vê a biblioteca.`
            : `Formas ocultas para '${charId}'.`, "success");
    } catch (e) {
        console.error(e);
        showToast("Erro ao alterar a biblioteca de formas.", "error");
    }
};

// Muda a ficha de um jogador a partir do valor que está na nuvem AGORA (não do que o painel
// mostrava), para não desfazer o que o jogador acabou de fazer. Um clique de cada vez.
// Se a resposta da nuvem se perder, tenta de novo com o mesmo código: o dano só entra uma vez.
let masterChangeChain = Promise.resolve();
let masterChangesWaiting = 0;
function masterChangeFicha(charId, change) {
    masterChangesWaiting++;
    masterChangeChain = masterChangeChain
        .then(() => sendMasterChange(charId, change))
        .finally(() => { masterChangesWaiting--; });
    return masterChangeChain;
}

async function sendMasterChange(charId, change) {
    const attempt = { id: newSaveId('m'), sent: false };
    for (let delay = 1500; ; delay = Math.min(15000, delay * 2)) {
        try {
            await changeFicha(charId, change, attempt);
            setSaveAlert('mestre', '');
            return true;
        } catch (e) {
            console.error(`Erro ao alterar a ficha '${charId}':`, e);
            const network = e.code && !['permission-denied', 'invalid-argument', 'not-found'].includes(e.code);
            if (!network || !isMasterSession) {
                setSaveAlert('mestre', '');
                showToast(e.message === 'ficha-apagada' ? `A ficha '${charId}' não existe mais.`
                    : attempt.sent ? `Não consegui confirmar a mudança em ${charId}. Confira a ficha antes de repetir.`
                    : `NÃO aplicado em ${charId}. Tente de novo.`, "error");
                return false;
            }
            if (delay === 1500) showToast(`Sem resposta da nuvem para ${charId}. Vou continuar tentando: não precisa clicar de novo.`, "error");
            setSaveAlert('mestre', '▲ Mudança do Mestre não salva · tentando de novo');
            await waitOrOnline(delay);
        }
    }
}

// Espera um tempo, ou até a internet voltar.
function waitOrOnline(ms) {
    return new Promise(resolve => {
        const done = () => { clearTimeout(timer); window.removeEventListener('online', done); resolve(); };
        const timer = setTimeout(done, ms);
        window.addEventListener('online', done);
    });
}

// Dano (-PV) gasta primeiro o Escudo e depois o PV.
window.masterQuickAdjustVitals = async function(charId, field, delta) {
    if (!requireMaster()) return;
    let message = '';
    const ok = await masterChangeFicha(charId, (f) => {
        if (field === 'currentPv' && delta < 0) {
            const damage = Math.abs(delta);
            const shield = toInt(f.currentShield);
            const absorbed = Math.min(shield, damage);
            const pv = Math.max(0, toInt(f.currentPv) - (damage - absorbed));
            message = absorbed === 0
                ? `${charId}: PV alterado para ${pv}`
                : absorbed === damage
                    ? `${charId}: Escudo absorveu ${damage} de dano! (Escudo: ${shield - absorbed})`
                    : `${charId}: Escudo quebrado! Sofreu ${damage - absorbed} no PV (PV: ${pv})`;
            return { currentPv: String(pv), currentShield: String(shield - absorbed) };
        }
        const value = Math.max(0, toInt(f[field]) + delta);
        const labelMap = { currentPv: 'PV', currentPp: 'PP', currentShield: 'Escudo' };
        message = `${charId}: ${labelMap[field] || field} alterado para ${value}`;
        return { [field]: String(value) };
    });
    if (ok) showToast(message, "info");
};

window.masterAddStatusToPlayer = async function(charId, selectId) {
    if (!requireMaster()) return;
    const selectEl = document.getElementById(selectId);
    if (!selectEl || !selectEl.value) return;
    const status = selectEl.value;
    selectEl.value = "";
    const ok = await masterChangeFicha(charId, (f) =>
        f.statusEffects.includes(status) ? null : { statusEffects: [...f.statusEffects, status] });
    if (ok) showToast(`Efeito '${status}' aplicado em ${charId}`, "info");
};

window.masterRemoveStatusFromPlayer = async function(charId, statusIndex) {
    if (!requireMaster()) return;
    const playerObj = window.importedPlayers.find(p => p.firestoreId === charId);
    const status = playerObj && Array.isArray(playerObj.statusEffects) && playerObj.statusEffects[statusIndex];
    if (!status) return;
    await masterChangeFicha(charId, (f) => ({ statusEffects: f.statusEffects.filter(s => s !== status) }));
};
window.masterSearchById = function() {
    const searchId = document.getElementById('master-search-id').value.trim();
    if (!searchId) {
        showToast("Digite um ID para procurar.", "error");
        return;
    }
    fetchAndLoadCharacterById(searchId);
};

// ================= INITIATIVE TRACKER FUNCTIONS =================
window.addInitiativeCombatant = function() {
    const nameInp = document.getElementById('init-new-name');
    const valInp = document.getElementById('init-new-val');
    const name = nameInp.value.trim();
    const val = parseInt(valInp.value, 10) || 0;
    if (!name) return;

    window.initiativeState.list.push({ name, init: val });
    nameInp.value = '';
    valInp.value = '';
    renderInitiativeList();
    saveMasterCombatState();
};

window.importPlayersToInitiative = function() {
    if (!window.importedPlayers || window.importedPlayers.length === 0) {
        showToast("Carrega as fichas primeiro!", "error");
        return;
    }
    window.importedPlayers.filter(p => !isAbsent(p.firestoreId)).forEach(p => {
        const cName = p.charName || p.firestoreId;
        const exists = window.initiativeState.list.some(item => item.name === cName);
        if (!exists) {
            window.initiativeState.list.push({ name: cName, init: 10, charId: p.firestoreId });
        }
    });
    renderInitiativeList();
    saveMasterCombatState();
    showToast("Jogadores adicionados à fila de iniciativa!", "success");
};

// A vez é da pessoa, não da posição: reordenar não pode passar a vez para outro.
function keepTurnWith(item) {
    const idx = window.initiativeState.list.indexOf(item);
    if (idx >= 0) window.initiativeState.turnIndex = idx;
}

window.sortInitiativeList = function() {
    const st = window.initiativeState;
    // Antes de a luta começar, a vez é de quem estiver no topo da fila.
    const started = isCombatStarted(st);
    const current = st.list[st.turnIndex];
    st.list.sort((a, b) => b.init - a.init);
    st.turnIndex = 0;
    if (started) keepTurnWith(current);
    renderInitiativeList();
    saveMasterCombatState();
};

window.moveInitiativeItem = function(idx, dir) {
    const list = window.initiativeState.list;
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const started = isCombatStarted(window.initiativeState);
    const current = list[window.initiativeState.turnIndex];
    const temp = list[idx];
    list[idx] = list[target];
    list[target] = temp;
    if (started) keepTurnWith(current);
    renderInitiativeList();
    saveMasterCombatState();
};

window.removeInitiativeItem = function(idx) {
    const st = window.initiativeState;
    st.started = isCombatStarted(st);
    st.list.splice(idx, 1);
    if (!st.list.length) st.started = false;
    if (idx < st.turnIndex) st.turnIndex--; // quem saiu já tinha jogado: a vez continua de quem era
    if (st.turnIndex >= st.list.length) {   // saiu o último da fila na vez dele: começa outra rodada
        st.turnIndex = 0;
        if (st.list.length) st.round = (st.round || 1) + 1;
    }
    renderInitiativeList();
    saveMasterCombatState();
};

// O primeiro clique ("Começar Luta") dá a vez ao primeiro da fila; os outros passam a vez.
window.nextInitiativeTurn = function() {
    const st = window.initiativeState;
    if (!st.list.length) {
        showToast("A fila está vazia. Adicione quem vai lutar.", "error");
        return;
    }
    if (!isCombatStarted(st)) {
        st.turnIndex = 0;
    } else if (++st.turnIndex >= st.list.length) {
        st.turnIndex = 0;
        st.round = (st.round || 1) + 1;
    }
    st.started = true;
    renderInitiativeList();
    saveMasterCombatState();
};

// Inimigo surpresa: os jogadores não veem na fila; na vez dele, aparece "???".
window.toggleInitiativeHidden = function(idx) {
    const item = window.initiativeState.list[idx];
    item.hidden = !item.hidden;
    renderInitiativeList();
    saveMasterCombatState();
};

window.clearInitiativeTracker = async function() {
    const ok = await askConfirm("Limpar toda a fila de iniciativa e reiniciar para a Rodada 1?");
    if (ok) {
        window.initiativeState = { round: 1, turnIndex: 0, list: [] };
        renderInitiativeList();
        saveMasterCombatState();
    }
};

function renderInitiativeList() {
    const roundEl = document.getElementById('init-round-display');
    if (roundEl) roundEl.innerText = window.initiativeState.round || 1;
    const started = isCombatStarted(window.initiativeState);
    document.getElementById('init-next-btn').textContent = started ? 'Próximo Turno ➔' : 'Começar Luta ▶';

    const container = document.getElementById('master-initiative-list');
    if (!container) return;

    const list = window.initiativeState.list || [];
    if (list.length === 0) {
        container.innerHTML = '<p class="text-xs text-zinc-500 italic">Fila vazia. Adicione combatentes ou clique em "+ Puxar Jogadores".</p>';
        return;
    }

    container.innerHTML = list.map((item, idx) => {
        const isCurrent = started && idx === window.initiativeState.turnIndex;
        return `
            <div class="flex flex-wrap justify-between items-center gap-2 p-2 rounded border transition ${isCurrent ? 'border-white bg-zinc-900' : 'border-zinc-900 bg-black/60'}">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold ${isCurrent ? 'text-amber-300' : 'text-zinc-500'}">${isCurrent ? '▶ TURNO' : `#${idx + 1}`}</span>
                    <span class="text-sm font-bold text-white">${escapeHtml(item.name)}</span>
                </div>
                <div class="flex items-center gap-1.5">
                    <input type="number" value="${item.init}" onchange="window.initiativeState.list[${idx}].init = parseInt(this.value,10)||0; saveMasterCombatState();" class="w-14 p-1 text-center text-xs border rounded">
                    <button type="button" onclick="toggleInitiativeHidden(${idx})" aria-pressed="${!!item.hidden}" title="${item.hidden ? 'Os jogadores não veem. Clique para mostrar.' : 'Os jogadores veem. Clique para esconder.'}" class="px-2 py-1 text-xs border rounded ${item.hidden ? 'border-amber-300 text-amber-300' : 'border-zinc-700 text-zinc-400 hover:border-white'}">${item.hidden ? 'Oculto' : 'Visível'}</button>
                    <button type="button" onclick="moveInitiativeItem(${idx}, -1)" title="Avançar na fila" class="px-2 py-1 text-xs border border-zinc-700 hover:border-white rounded">▲</button>
                    <button type="button" onclick="moveInitiativeItem(${idx}, 1)" title="Atrasar na fila" class="px-2 py-1 text-xs border border-zinc-700 hover:border-white rounded">▼</button>
                    <button type="button" onclick="removeInitiativeItem(${idx})" class="px-2 py-1 text-xs border border-red-900 text-red-400 hover:bg-red-950 rounded">✕</button>
                </div>
            </div>
        `;
    }).join('');
}

// ================= MASTER NPCS / BOSSES & POSTURE SYSTEM =================
window.addMasterNpc = function() {
    window.masterNpcs.push(normalizeNpc({
        name: `Inimigo ${window.masterNpcs.length + 1}`,
        pv: 500,
        maxPv: 500,
        pp: 100,
        shield: 0,
        posture: 5,
        maxPosture: 5,
        weaknesses: ["Fogo", "Água"],
        resistances: [],
        guardBroken: false,
        brokenByElement: "",
        statuses: []
    }));
    const added = window.masterNpcs[window.masterNpcs.length - 1];
    openMasterCards.add(`n:${added.id}`);
    openMonsterSheets.add(added.id); // inimigo novo já abre a ficha para preencher
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.removeMasterNpc = async function(idx) {
    const ok = await askConfirm("Remover este inimigo do combate?");
    if (ok) {
        window.masterNpcs.splice(idx, 1);
        renderMasterNpcsList();
        saveMasterCombatState();
    }
};

window.updateNpcMaxPosture = function(idx, val) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    const maxP = Math.max(0, Math.min(20, parseInt(val, 10) || 0));
    npc.maxPosture = maxP;
    npc.posture = maxP;
    npc.guardBroken = false;
    npc.brokenByElement = "";
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.toggleNpcElementTag = function(idx, field, elementName) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    if (!Array.isArray(npc[field])) npc[field] = [];
    const pos = npc[field].indexOf(elementName);
    if (pos >= 0) {
        npc[field].splice(pos, 1);
    } else {
        npc[field].push(elementName);
    }
    renderMasterNpcsList();
    saveMasterCombatState();
};

// Damage Posture (by clicking a cube or a Weakness Element button)
window.damageNpcPosture = function(idx, amount = 1, elementUsed = "") {
    const npc = window.masterNpcs[idx];
    if (!npc || !npc.maxPosture || npc.maxPosture <= 0) return;

    const prevPosture = npc.posture !== undefined ? npc.posture : npc.maxPosture;
    if (prevPosture <= 0) {
        showToast(`${npc.name} já está com a Guarda Quebrada!`, "info");
        return;
    }

    npc.posture = Math.max(0, prevPosture - amount);

    if (npc.posture === 0) {
        npc.guardBroken = true;
        npc.brokenByElement = elementUsed || "Ataque";
        if (!Array.isArray(npc.statuses)) npc.statuses = [];

        if (!npc.statuses.includes("Guarda Quebrada (Vulnerável)")) {
            npc.statuses.push("Guarda Quebrada (Vulnerável)");
        }

        // Apply automatic elemental debuff when broken by an element
        if (elementUsed && window.elementsData && window.elementsData[elementUsed]) {
            const debuffName = window.elementsData[elementUsed].effectName === "Cisalhamento de Vento"
                ? "Cisalhamento 1x"
                : window.elementsData[elementUsed].effectName;

            if (!npc.statuses.includes(debuffName)) {
                npc.statuses.push(debuffName);
            }
            showToast(`💥 GUARDA QUEBRADA em ${npc.name} com ${elementUsed}! Aplicou ${debuffName} automaticamente!`, "success");
            pushRollLogToCloud({
                charName: npc.name,
                type: "💥 QUEBRA DE GUARDA",
                title: `Postura 0/${npc.maxPosture} (${elementUsed})`,
                total: debuffName,
                details: `${npc.name} ficou Vulnerável (+Dano recebido) e sofreu o debuff elemental: ${debuffName}!`
            });
        } else {
            showToast(`💥 GUARDA QUEBRADA em ${npc.name}! Inimigo Vulnerável!`, "success");
        }
    } else {
        showToast(`Postura de ${npc.name}: ${npc.posture}/${npc.maxPosture}`, "info");
    }

    renderMasterNpcsList();
    saveMasterCombatState();
};

window.setNpcPostureByCube = function(idx, cubeIndex) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    // If clicking the top active cube, reduce by 1; otherwise set to that cube count
    if (npc.posture === cubeIndex + 1) {
        damageNpcPosture(idx, 1, "");
    } else {
        npc.posture = cubeIndex + 1;
        npc.guardBroken = false;
        npc.brokenByElement = "";
        renderMasterNpcsList();
        saveMasterCombatState();
    }
};

window.restoreNpcPosture = function(idx) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    npc.posture = npc.maxPosture || 5;
    npc.guardBroken = false;
    npc.brokenByElement = "";
    if (Array.isArray(npc.statuses)) {
        npc.statuses = npc.statuses.filter(s => s !== "Guarda Quebrada (Vulnerável)");
    }
    showToast(`Guarda de ${npc.name} restaurada (${npc.posture}/${npc.maxPosture})!`, "info");
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.adjustNpcVital = function(idx, field, delta) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;

    if (field === 'pv' && delta < 0) {
        const dmg = Math.abs(delta);
        if (npc.shield > 0) {
            if (npc.shield >= dmg) {
                npc.shield -= dmg;
            } else {
                const rest = dmg - npc.shield;
                npc.shield = 0;
                npc.pv = Math.max(0, npc.pv - rest);
            }
        } else {
            npc.pv = Math.max(0, npc.pv - dmg);
        }
    } else {
        npc[field] = Math.max(0, (parseInt(npc[field], 10) || 0) + delta);
        if (field === 'pv' && npc.pv > (npc.maxPv || 500)) {
            npc.maxPv = npc.pv;
        }
    }
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.addNpcStatus = function(idx, selectId) {
    const sel = document.getElementById(selectId);
    if (!sel || !sel.value) return;
    const npc = window.masterNpcs[idx];
    if (!npc.statuses) npc.statuses = [];
    if (!npc.statuses.includes(sel.value)) {
        npc.statuses.push(sel.value);
        renderMasterNpcsList();
        saveMasterCombatState();
    }
    sel.value = "";
};

window.removeNpcStatus = function(npcIdx, stIdx) {
    window.masterNpcs[npcIdx].statuses.splice(stIdx, 1);
    renderMasterNpcsList();
    saveMasterCombatState();
};

function renderMasterNpcsList() {
    const container = document.getElementById('master-npcs-list');
    if (!container) return;
    if (!window.masterNpcs || window.masterNpcs.length === 0) {
        container.innerHTML = '<p class="text-xs text-zinc-500 italic">Nenhum inimigo ou Boss ativo. Clique em "+ Criar Inimigo / Boss" para adicionar.</p>';
        return;
    }

    window.masterNpcs.forEach(normalizeNpc);
    container.innerHTML = window.masterNpcs.map((npc, idx) => {
        const stepId = `npc-step-${npc.id}`;
        const sheetOpen = openMonsterSheets.has(npc.id);
        const statusSelId = `npc-st-sel-${idx}`;
        const maxPosture = npc.maxPosture !== undefined ? npc.maxPosture : 5;
        const curPosture = npc.posture !== undefined ? npc.posture : maxPosture;
        const isBroken = maxPosture > 0 && curPosture === 0;
        const weaknesses = Array.isArray(npc.weaknesses) ? npc.weaknesses : [];
        const resistances = Array.isArray(npc.resistances) ? npc.resistances : [];
        const maxPv = npc.maxPv || Math.max(npc.pv || 500, 1);

        // Build Posture Cubes HTML
        let cubesHtml = '';
        if (maxPosture === 0) {
            cubesHtml = '<span class="text-xs text-zinc-500 italic">Postura Inquebrável (0/0)</span>';
        } else {
            for (let c = 0; c < maxPosture; c++) {
                const active = c < curPosture;
                cubesHtml += `
                    <button type="button" onclick="setNpcPostureByCube(${idx}, ${c})" title="Cubo de Postura ${c + 1}" class="posture-cube ${active ? 'posture-cube-active' : 'posture-cube-broken'}">
                        ${active ? '■' : '✕'}
                    </button>
                `;
            }
        }

        // Weakness Quick-Hit Buttons (causes -1 Posture and triggers auto elemental debuff on 0)
        const weaknessHitButtons = maxPosture > 0 && weaknesses.length > 0
            ? weaknesses.map(wEl => `
                <button type="button" onclick="damageNpcPosture(${idx}, 1, '${wEl}')" class="px-2.5 py-1 text-[11px] uppercase tracking-wider border border-amber-600/80 bg-amber-950/40 hover:bg-amber-900 text-amber-200 rounded font-bold transition">
                    ⚡ Quebrar c/ ${escapeHtml(wEl)} (-1)
                </button>
            `).join('')
            : '';

        // Weakness & Resistance Selector Pills
        const weaknessPills = allElementsList.map(el => {
            const active = weaknesses.includes(el);
            return `<button type="button" onclick="toggleNpcElementTag(${idx}, 'weaknesses', '${el}')" class="px-2 py-0.5 text-[10px] uppercase rounded border transition ${active ? 'border-amber-400 bg-amber-950/70 text-amber-200 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'}">${el}</button>`;
        }).join('');

        const resistancePills = allElementsList.map(el => {
            const active = resistances.includes(el);
            return `<button type="button" onclick="toggleNpcElementTag(${idx}, 'resistances', '${el}')" class="px-2 py-0.5 text-[10px] uppercase rounded border transition ${active ? 'border-blue-400 bg-blue-950/70 text-blue-200 font-bold' : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'}">${el}</button>`;
        }).join('');

        const tagsHtml = (npc.statuses || []).map((st, sIdx) => `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] border border-red-900/60 bg-red-950/40 text-red-200 rounded">
                ${statusIcon(st, 12)}${escapeHtml(st)}
                <button type="button" onclick="removeNpcStatus(${idx}, ${sIdx})" class="text-red-400 hover:text-white font-bold">✕</button>
            </span>
        `).join(' ');

        const row = masterRowHtml({
            key: `n:${npc.id}`,
            name: npc.name,
            detail: `Postura ${curPosture}/${maxPosture}${resistances.length ? ` · resiste a ${resistances.join(', ')}` : ''}`,
            alert: isBroken ? '💥 Guarda quebrada' : '',
            imageHtml: `<span class="monster-mini" style="border-color:${elementAccentColors[npc.element] || '#333'}">${isImageSource(npc.image) ? `<img ${imgSrcAttr(npc.image)} alt="">` : icon(npc.element, 22)}</span>`,
            tags: npc.statuses || [],
            vitals: [
                { label: 'PV', cur: npc.pv, max: maxPv, fill: 'red' },
                { label: 'PP', cur: npc.pp || 0 },
                { label: 'Escudo', cur: npc.shield || 0 }
            ]
        });
        if (!openMasterCards.has(`n:${npc.id}`)) return `<div class="master-card ${isBroken ? 'enemy-guard-broken' : ''}">${row}</div>`;

        return `
            <div class="master-card ${isBroken ? 'enemy-guard-broken' : ''}">${row}
            <div class="master-card-body">
                <!-- PV, Escudo e PP -->
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                        <div class="flex items-center gap-1.5">
                            <span class="text-[10px] uppercase text-zinc-400">Dano/Cura:</span>
                            <input type="number" id="${stepId}" value="${keptValue(stepId, 25)}" data-keep min="1" class="w-16 p-1 text-center text-xs border rounded">
                        </div>
                        <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                            <span class="text-xs text-red-400 font-bold">PV: ${npc.pv}/${maxPv}</span>
                            <div class="flex gap-1">
                                <button type="button" onclick="adjustNpcVital(${idx}, 'pv', -(parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-red-900 text-red-300 hover:bg-red-950 rounded font-bold">-PV</button>
                                <button type="button" onclick="adjustNpcVital(${idx}, 'pv', (parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-green-900 text-green-300 hover:bg-green-950 rounded font-bold">+PV</button>
                            </div>
                        </div>
                        <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                            <span class="text-xs text-amber-300 font-bold">Escudo: ${npc.shield || 0}</span>
                            <div class="flex gap-1">
                                <button type="button" onclick="adjustNpcVital(${idx}, 'shield', -(parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-zinc-700 rounded">-</button>
                                <button type="button" onclick="adjustNpcVital(${idx}, 'shield', (parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-amber-900 text-amber-300 rounded">+</button>
                            </div>
                        </div>
                        <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                            <span class="text-xs text-blue-400 font-bold">PP: ${npc.pp || 0}</span>
                            <div class="flex gap-1">
                                <button type="button" onclick="adjustNpcVital(${idx}, 'pp', -(parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-blue-900 text-blue-300 rounded">-</button>
                                <button type="button" onclick="adjustNpcVital(${idx}, 'pp', (parseInt(document.getElementById('${stepId}').value,10)||10))" class="px-2 py-0.5 text-xs border border-zinc-700 rounded">+</button>
                            </div>
                        </div>
                    </div>

                <!-- Posture Cubes Box -->
                <div class="p-3 border border-zinc-900 rounded bg-zinc-950/60 space-y-2.5">
                    <div class="flex flex-wrap justify-between items-center gap-2">
                        <div class="flex items-center gap-2">
                            <span class="text-xs uppercase tracking-widest font-bold text-amber-300">Barra de Postura:</span>
                            <span class="text-xs font-bold text-white">${curPosture} / ${maxPosture}</span>
                        </div>
                        <div class="flex gap-1.5">
                            ${maxPosture > 0 ? `
                                <button type="button" onclick="damageNpcPosture(${idx}, 1, '')" class="px-2 py-1 text-[10px] uppercase border border-zinc-700 hover:border-white bg-zinc-900 rounded font-bold">-1 Postura</button>
                                <button type="button" onclick="restoreNpcPosture(${idx})" class="px-2 py-1 text-[10px] uppercase border border-amber-700 text-amber-300 hover:bg-amber-950 rounded font-bold">↻ Restaurar Guarda</button>
                            ` : ''}
                        </div>
                    </div>

                    <!-- Interactive Cubes Row -->
                    <div class="flex flex-wrap gap-1.5 items-center py-1">
                        ${cubesHtml}
                    </div>

                    <!-- Quick Weakness Attack Buttons -->
                    ${weaknessHitButtons ? `
                        <div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-900">
                            <span class="text-[10px] uppercase text-zinc-400 mr-1">Atacar Fraqueza:</span>
                            ${weaknessHitButtons}
                        </div>
                    ` : ''}
                </div>

                <!-- DoTs & Status Row -->
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap gap-1 items-center">
                        <span class="text-[10px] uppercase text-zinc-500">DoTs/Status Ativos:</span>
                        ${tagsHtml || '<span class="text-[11px] text-zinc-600 italic">Sem efeitos</span>'}
                    </div>
                    <select id="${statusSelId}" onchange="addNpcStatus(${idx}, '${statusSelId}')" class="text-xs p-1 border rounded">
                        <option value="">+ Aplicar DoT/Efeito...</option>
                        <option value="Guarda Quebrada (Vulnerável)">Guarda Quebrada (Vulnerável)</option>
                        <option value="Slow">Slow</option>
                        <option value="Queimadura">Queimadura</option>
                        <option value="Desequilíbrio">Desequilíbrio</option>
                        <option value="Cisalhamento 1x">Cisalhamento 1x</option>
                        <option value="Cisalhamento 2x">Cisalhamento 2x</option>
                        <option value="Cisalhamento 3x">Cisalhamento 3x</option>
                        <option value="Cisalhamento 4x">Cisalhamento 4x</option>
                        <option value="Cisalhamento 5x">Cisalhamento 5x</option>
                        <option value="Choque">Choque</option>
                        <option value="Congelamento">Congelamento</option>
                        <option value="Sangramento">Sangramento</option>
                        <option value="Ofuscamento">Ofuscamento</option>
                        <option value="Anulação">Anulação</option>
                    </select>
                </div>

                <!-- Ficha do Monstro (abre e fecha): nome, máximos, fraquezas, atributos e habilidades -->
                <div class="flex flex-wrap items-center gap-2">
                    <button type="button" onclick="toggleMonsterSheet('${npc.id}')" aria-expanded="${sheetOpen}" class="px-3 py-1.5 text-xs uppercase tracking-wider border ${sheetOpen ? 'border-white bg-white text-black' : 'border-zinc-600 hover:border-white'} rounded font-bold">${sheetOpen ? '▾ Fechar Ficha' : '▸ Ficha do Monstro'}</button>
                    <button type="button" onclick="saveNpcToBestiary(${idx})" class="px-3 py-1.5 text-xs uppercase tracking-wider border border-zinc-700 hover:border-white rounded font-bold">${npc.bestiaryId && window.masterBestiary.some(b => b.id === npc.bestiaryId) ? '↻ Atualizar no Bestiário' : '＋ Salvar no Bestiário'}</button>
                    <button type="button" onclick="removeMasterNpc(${idx})" class="px-3 py-1.5 text-xs uppercase tracking-wider border border-red-900 text-red-400 hover:bg-red-950 rounded font-bold">Apagar</button>
                    <span class="text-xs italic text-zinc-500 flex items-center gap-1">${icon(npc.element, 12)} ${escapeHtml(npc.element)}${npc.kind ? ' · ' + escapeHtml(npc.kind) : ''} · Nv ${escapeHtml(String(npc.level))} · ${npc.abilities.length} habilidade(s)</span>
                </div>
                ${sheetOpen ? `
                <div class="flex flex-wrap items-center gap-2">
                    <input type="text" value="${escapeHtml(npc.name)}" aria-label="Nome do inimigo" oninput="updateNpcName(${idx}, this)" class="monster-title p-1 text-2xl border rounded w-full sm:w-64 sm:flex-1">
                    <label class="text-xs text-zinc-400">PV Máx. <input type="number" value="${maxPv}" min="1" onchange="window.masterNpcs[${idx}].maxPv = parseInt(this.value,10)||500; renderMasterNpcsList(); saveMasterCombatState();" class="w-20 p-1 text-center text-xs border rounded"></label>
                    <label class="text-xs text-zinc-400">Cubos de Postura <input type="number" value="${maxPosture}" min="0" max="20" onchange="updateNpcMaxPosture(${idx}, this.value)" class="w-14 p-1 text-center text-xs border rounded"></label>
                </div>
                <!-- Weaknesses & Resistances Toggles -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div class="p-2.5 border border-zinc-900 rounded bg-zinc-950/30 space-y-1.5">
                        <span class="block text-[10px] uppercase tracking-wider text-amber-300 font-bold">Fraquezas Elementais (Quebram Postura):</span>
                        <div class="flex flex-wrap gap-1">${weaknessPills}</div>
                    </div>
                    <div class="p-2.5 border border-zinc-900 rounded bg-zinc-950/30 space-y-1.5">
                        <span class="block text-[10px] uppercase tracking-wider text-blue-300 font-bold">Resistências Elementais:</span>
                        <div class="flex flex-wrap gap-1">${resistancePills}</div>
                    </div>
                </div>
                ${monsterSheetHtml(npc, idx)}` : ''}
            </div>
            </div>
        `;
    }).join('');
    container.querySelectorAll('.monster-text').forEach(autoGrowTextarea);
}

// ================= FICHA DE MONSTRO & BESTIÁRIO =================
// Cada inimigo do combate pode abrir uma "Ficha do Monstro" com imagem, lore, atributos
// (com rolagem) e habilidades (com dados). O Bestiário guarda monstros prontos para
// colocar no combate com um clique. Tudo fica no documento config/combat_state
// (campos masterNpcs e bestiary), que só o Mestre lê e escreve.
window.masterBestiary = [];
const openMonsterSheets = new Set(); // ids dos inimigos com a ficha aberta
const NPC_ATTRS = [['vigor', 'Vigor'], ['destreza', 'Destreza'], ['mente', 'Mente'], ['determinacao', 'Determinação']];
const NPC_IMAGE_LIMITS = { maxWidth: 600, maxHeight: 800, maxBytes: 150 * 1024 };

// Completa inimigos antigos (sem ficha) com os campos novos.
function normalizeNpc(npc) {
    if (!npc.id) npc.id = randomImageId();
    if (npc.level === undefined) npc.level = 1;
    if (!window.elementsData[npc.element]) npc.element = 'Físico';
    if (typeof npc.kind !== 'string') npc.kind = '';
    if (typeof npc.image !== 'string') npc.image = '';
    if (typeof npc.lore !== 'string') npc.lore = '';
    if (!npc.attrs || typeof npc.attrs !== 'object') npc.attrs = {};
    NPC_ATTRS.forEach(([key]) => { if (npc.attrs[key] === undefined) npc.attrs[key] = 1; });
    if (!Array.isArray(npc.abilities)) npc.abilities = [];
    if (npc.maxPp === undefined) npc.maxPp = npc.pp || 0;
    return npc;
}

// Partes "de modelo" de um monstro (o que vai para o Bestiário, sem o estado do combate).
function npcTemplate(npc) {
    return JSON.parse(JSON.stringify({
        name: npc.name, kind: npc.kind, level: npc.level, element: npc.element,
        image: npc.image, lore: npc.lore, attrs: npc.attrs, abilities: npc.abilities,
        maxPv: npc.maxPv, maxPp: npc.maxPp, maxPosture: npc.maxPosture,
        weaknesses: npc.weaknesses || [], resistances: npc.resistances || []
    }));
}

// Salvar texto sem redesenhar a lista (para não perder o cursor enquanto se escreve).
let npcSaveTimer = null;
function scheduleCombatSave() {
    clearTimeout(npcSaveTimer);
    npcSaveTimer = setTimeout(saveMasterCombatState, 700);
}

window.toggleMonsterSheet = function(id) {
    if (openMonsterSheets.has(id)) openMonsterSheets.delete(id);
    else openMonsterSheets.add(id);
    renderMasterNpcsList();
};

// Troca o nome também na linha do inimigo, sem redesenhar (para não perder o cursor).
window.updateNpcName = function(idx, input) {
    window.masterNpcs[idx].name = input.value;
    input.closest('.master-card').querySelector('.master-row-name').textContent = input.value;
    scheduleCombatSave();
};

window.updateNpcField = function(idx, field, value) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    if (['level', 'maxPp'].includes(field)) value = Math.max(0, parseInt(value, 10) || 0);
    npc[field] = value;
    if (field === 'element') renderMasterNpcsList(); // troca o ícone e a cor
    scheduleCombatSave();
};

window.adjustNpcAttr = function(idx, key, delta) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    npc.attrs[key] = Math.max(0, Math.min(10, (parseInt(npc.attrs[key], 10) || 0) + delta));
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.addNpcAbility = function(idx) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    npc.abilities.push({ name: 'Novo Ataque', cost: 0, dice: '', effect: '' });
    renderMasterNpcsList();
    saveMasterCombatState();
};

window.updateNpcAbility = function(idx, aIdx, field, value) {
    const ab = window.masterNpcs[idx] && window.masterNpcs[idx].abilities[aIdx];
    if (!ab) return;
    ab[field] = field === 'cost' ? Math.max(0, parseInt(value, 10) || 0) : value;
    scheduleCombatSave();
};

window.removeNpcAbility = async function(idx, aIdx) {
    const npc = window.masterNpcs[idx];
    if (!npc || !npc.abilities[aIdx]) return;
    const ok = await askConfirm(`Remover "${npc.abilities[aIdx].name || 'habilidade'}" de ${npc.name}?`);
    if (!ok) return;
    npc.abilities.splice(aIdx, 1);
    renderMasterNpcsList();
    saveMasterCombatState();
};

// ---------- Imagem do monstro ----------
window.onNpcImageFile = async function(event, idx) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    const npc = window.masterNpcs[idx];
    if (!file || !npc) return;
    const status = document.getElementById(`npc-img-status-${npc.id}`);
    if (status) status.textContent = 'Enviando imagem...';
    try {
        const { ref } = await uploadImageFile(file, NPC_IMAGE_LIMITS);
        npc.image = ref;
        renderMasterNpcsList();
        saveMasterCombatState();
    } catch (e) {
        console.error(e);
        if (status) status.textContent = imageUploadErrorMessage(e);
    }
};

window.onNpcImageLink = function(input, idx) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    npc.image = input.value.trim();
    const frame = document.getElementById(`npc-img-${npc.id}`);
    if (frame) frame.innerHTML = isImageSource(npc.image) ? `<img ${imgSrcAttr(npc.image)} alt="">` : '<span>sem imagem</span>';
    scheduleCombatSave();
};

window.removeNpcImage = function(idx) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    npc.image = '';
    renderMasterNpcsList();
    saveMasterCombatState();
};

// ---------- Rolagens do monstro (vão para o feed do Mestre) ----------
function showMasterDiceModal(contentHtml, isCrit, isFumble) {
    document.getElementById('dice-result-content').innerHTML = contentHtml;
    document.getElementById('dice-modal').classList.remove('hidden');
    applyDiceModalAnimation(isCrit, isFumble);
}

function monsterCritBannerHtml(elName) {
    const elObj = window.elementsData[elName] || window.elementsData['Físico'];
    return `
        <div class="p-3 mt-4 border-t text-left space-y-1" style="border-color:${elementAccentColors[elName] || '#fff'}">
            <p class="text-sm uppercase flex items-center justify-center gap-2" style="color:${elementAccentColors[elName] || '#fff'}">${icon(elName, 18)} ${escapeHtml(elName)} · ${escapeHtml(elObj.effectName)}</p>
            <p class="text-sm text-zinc-300 italic text-center">${escapeHtml(elObj.desc)}</p>
        </div>
    `;
}

window.rollNpcAttribute = function(idx, key) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    const label = (NPC_ATTRS.find(([k]) => k === key) || [key, key])[1];
    const res = executeAttributePoolRoll(String(npc.attrs[key]));
    showMasterDiceModal(`
        <p class="text-sm text-zinc-500 italic">${escapeHtml(npc.name)}</p>
        <p class="text-base text-zinc-300 uppercase">${escapeHtml(label)}</p>
        ${buildDiceNumberHtml(res.chosen, res.isCrit, res.isFumble)}
        <p class="text-sm text-zinc-500 italic">${res.poolLabel} → ${res.isZeroAttr ? 'pior' : 'maior'}: ${res.chosen} [${res.rolls.join(', ')}]</p>
        ${res.isCrit ? monsterCritBannerHtml(npc.element) : ''}
    `, res.isCrit, res.isFumble);
    pushRollLogToCloud({
        charName: npc.name,
        type: res.isCrit ? '🔥 CRÍTICO' : 'Monstro',
        title: label,
        total: res.chosen,
        details: `${res.poolLabel} → ${res.isZeroAttr ? 'Pior' : 'Maior'}: ${res.chosen} [${res.rolls.join(', ')}]`
    });
};

window.useNpcAbility = function(idx, aIdx) {
    const npc = window.masterNpcs[idx];
    const ab = npc && npc.abilities[aIdx];
    if (!ab) return;
    const cost = parseInt(ab.cost, 10) || 0;
    if (cost > (parseInt(npc.pp, 10) || 0)) {
        showToast(`${npc.name} não tem PP suficiente (${npc.pp || 0}/${cost}).`, 'error');
        return;
    }
    npc.pp = (parseInt(npc.pp, 10) || 0) - cost;
    const roll = parseAndRollFormula(ab.dice || '');
    showMasterDiceModal(`
        <p class="text-sm text-zinc-500 italic">${escapeHtml(npc.name)}</p>
        <p class="text-xl text-white monster-title">${escapeHtml(ab.name || 'Habilidade')}</p>
        ${roll ? buildDiceNumberHtml(roll.total, false, false) + `<p class="text-sm text-zinc-500 italic">${escapeHtml(roll.formula)} [${roll.rolls.join(', ')}]${roll.mod ? ` ${roll.mod > 0 ? '+' : ''}${roll.mod}` : ''}</p>` : ''}
        ${!roll && ab.dice && ab.dice.trim() ? diceHelpHtml(ab.dice) : ''}
        ${cost ? `<p class="text-sm text-blue-300 mt-2">−${cost} PP · restam ${npc.pp}</p>` : ''}
        ${ab.effect ? `<p class="text-sm text-zinc-300 mt-3 text-left whitespace-pre-line">${escapeHtml(ab.effect)}</p>` : ''}
    `, false, false);
    pushRollLogToCloud({
        charName: npc.name,
        type: 'Monstro',
        title: ab.name || 'Habilidade',
        total: roll ? roll.total : (cost ? `${cost} PP` : '—'),
        details: roll ? `${roll.formula} [${roll.rolls.join(', ')}]` : (ab.effect || '').slice(0, 300)
    });
    renderMasterNpcsList();
    saveMasterCombatState();
};

// ---------- Bestiário ----------
async function saveBestiary() {
    if (!isMasterSession) return;
    try {
        await setDoc(doc(db, 'config', 'combat_state'), { bestiary: window.masterBestiary }, { merge: true });
    } catch (e) {
        console.error('Erro ao salvar o bestiário:', e);
        showToast('Erro ao salvar o bestiário.', 'error');
    }
}

window.saveNpcToBestiary = async function(idx) {
    const npc = window.masterNpcs[idx];
    if (!npc) return;
    const existing = npc.bestiaryId && window.masterBestiary.find(b => b.id === npc.bestiaryId);
    if (existing) {
        const ok = await askConfirm(`Atualizar "${existing.name}" no Bestiário com os dados atuais deste monstro?`);
        if (!ok) return;
        Object.assign(existing, npcTemplate(npc), { name: npc.name.replace(/\s+\d+$/, '') });
        showToast(`"${existing.name}" atualizado no Bestiário.`, 'success');
    } else {
        const entry = { id: randomImageId(), ...npcTemplate(npc), name: npc.name.replace(/\s+\d+$/, '') };
        window.masterBestiary.push(entry);
        npc.bestiaryId = entry.id;
        showToast(`"${entry.name}" salvo no Bestiário.`, 'success');
        saveMasterCombatState();
    }
    renderBestiary();
    saveBestiary();
};

window.spawnFromBestiary = function(id) {
    const entry = window.masterBestiary.find(b => b.id === id);
    if (!entry) return;
    const sameBase = window.masterNpcs.filter(n => n.bestiaryId === id).length;
    const npc = normalizeNpc({
        ...JSON.parse(JSON.stringify(entry)),
        id: randomImageId(),
        bestiaryId: id,
        name: sameBase > 0 ? `${entry.name} ${sameBase + 1}` : entry.name,
        pv: entry.maxPv || 500,
        pp: entry.maxPp || 0,
        shield: 0,
        posture: entry.maxPosture !== undefined ? entry.maxPosture : 5,
        guardBroken: false,
        brokenByElement: '',
        statuses: []
    });
    window.masterNpcs.push(npc);
    openMasterCards.add(`n:${npc.id}`);
    renderMasterNpcsList();
    saveMasterCombatState();
    showToast(`${npc.name} entrou no combate.`, 'success');
};

window.deleteFromBestiary = async function(id) {
    const entry = window.masterBestiary.find(b => b.id === id);
    if (!entry) return;
    const ok = await askConfirm(`Apagar "${entry.name}" do Bestiário? Os monstros que já estão no combate continuam lá.`);
    if (!ok) return;
    window.masterBestiary = window.masterBestiary.filter(b => b.id !== id);
    renderBestiary();
    saveBestiary();
};

function renderBestiary() {
    const list = document.getElementById('master-bestiary-list');
    const count = document.getElementById('bestiary-count');
    if (count) count.textContent = window.masterBestiary.length;
    if (!list) return;
    if (!window.masterBestiary.length) {
        list.innerHTML = '<p class="text-sm italic text-zinc-500">Bestiário vazio. Monte um monstro no combate, abra a ficha dele e clique em "Salvar no Bestiário".</p>';
        return;
    }
    list.innerHTML = window.masterBestiary.map(b => `
        <div class="bestiary-card">
            <div class="bestiary-thumb">${isImageSource(b.image) ? `<img ${imgSrcAttr(b.image)} alt="">` : icon(b.element, 26)}</div>
            <div class="min-w-0 flex-1">
                <p class="monster-title text-xl text-white truncate">${escapeHtml(b.name)}</p>
                <p class="text-xs italic text-zinc-400 flex items-center gap-1">${icon(b.element, 12)} ${escapeHtml(b.element)}${b.kind ? ' · ' + escapeHtml(b.kind) : ''} · Nv ${escapeHtml(String(b.level || 1))} · ${escapeHtml(String(b.maxPv || 0))} PV</p>
                <div class="flex flex-wrap gap-2 mt-2">
                    <button type="button" onclick="spawnFromBestiary('${b.id}')" class="px-2.5 py-1 text-xs uppercase tracking-wider bg-white text-black font-bold rounded">+ Combate</button>
                    <button type="button" onclick="deleteFromBestiary('${b.id}')" class="px-2 py-1 text-xs text-zinc-500 hover:text-red-400 underline">Apagar</button>
                </div>
            </div>
        </div>
    `).join('');
}

function monsterSheetHtml(npc, idx) {
    const hasImage = isImageSource(npc.image);
    const uploaded = isUploadedImage(npc.image);
    const color = elementAccentColors[npc.element] || '#fff';
    const attrs = NPC_ATTRS.map(([key, label]) => `
        <div class="monster-attr">
            <span class="text-xs uppercase tracking-widest text-zinc-400">${label}</span>
            <div class="flex items-center gap-2 my-1">
                <button type="button" onclick="adjustNpcAttr(${idx}, '${key}', -1)" class="w-7 h-7 border border-zinc-700 hover:border-white rounded" aria-label="Diminuir ${label}">−</button>
                <span class="monster-title text-3xl w-8 text-center">${npc.attrs[key]}</span>
                <button type="button" onclick="adjustNpcAttr(${idx}, '${key}', 1)" class="w-7 h-7 border border-zinc-700 hover:border-white rounded" aria-label="Aumentar ${label}">+</button>
            </div>
            <button type="button" onclick="rollNpcAttribute(${idx}, '${key}')" class="w-full py-1 text-xs uppercase tracking-widest border border-zinc-700 hover:border-white rounded">Rolar</button>
        </div>
    `).join('');
    const abilities = npc.abilities.map((ab, aIdx) => `
        <div class="monster-ability">
            <div class="flex flex-wrap items-center gap-2">
                <input type="text" value="${escapeHtml(ab.name)}" placeholder="Nome do ataque / habilidade" oninput="updateNpcAbility(${idx}, ${aIdx}, 'name', this.value)" class="monster-title text-xl flex-1 min-w-[10rem] p-1 border rounded">
                <label class="text-xs text-zinc-400">PP <input type="number" min="0" value="${ab.cost || 0}" oninput="updateNpcAbility(${idx}, ${aIdx}, 'cost', this.value)" class="w-14 p-1 text-center border rounded"></label>
                <label class="text-xs text-zinc-400">Dados <input type="text" value="${escapeHtml(ab.dice || '')}" placeholder="3d8+10" oninput="updateNpcAbility(${idx}, ${aIdx}, 'dice', this.value)" class="w-24 p-1 text-center border rounded"></label>
                <button type="button" onclick="useNpcAbility(${idx}, ${aIdx})" class="px-3 py-1 text-xs uppercase tracking-wider bg-white text-black font-bold rounded">Usar</button>
                <button type="button" onclick="removeNpcAbility(${idx}, ${aIdx})" class="text-red-400 hover:text-white font-bold px-1" aria-label="Remover habilidade">✕</button>
            </div>
            <textarea rows="2" placeholder="Efeito, aplicação, condições..." oninput="updateNpcAbility(${idx}, ${aIdx}, 'effect', this.value); autoGrowTextarea(this)" class="monster-text mt-2">${escapeHtml(ab.effect || '')}</textarea>
        </div>
    `).join('');

    return `
        <div class="monster-sheet" style="--mc:${color}">
            <div class="flex flex-col sm:flex-row gap-4">
                <div class="sm:w-40 shrink-0 space-y-2">
                    <div id="npc-img-${npc.id}" class="monster-portrait">${hasImage ? `<img ${imgSrcAttr(npc.image)} alt="">` : '<span>sem imagem</span>'}</div>
                    <label class="block text-center px-2 py-1 text-xs uppercase tracking-wider border border-zinc-600 hover:border-white rounded font-bold cursor-pointer">
                        Enviar imagem
                        <input type="file" accept="image/*" class="hidden" onchange="onNpcImageFile(event, ${idx})">
                    </label>
                    <input type="text" value="${uploaded ? '' : escapeHtml(npc.image)}" placeholder="${uploaded ? 'imagem enviada ✓' : 'ou link (https://...)'}" oninput="onNpcImageLink(this, ${idx})" class="w-full p-1 text-xs border rounded">
                    ${npc.image ? `<button type="button" onclick="removeNpcImage(${idx})" class="text-[11px] text-zinc-500 hover:text-red-400 underline">Remover imagem</button>` : ''}
                    <p id="npc-img-status-${npc.id}" class="text-[11px] italic text-zinc-500"></p>
                </div>
                <div class="flex-1 min-w-0 space-y-3">
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <label class="text-xs uppercase tracking-widest text-zinc-400">Tipo
                            <input type="text" value="${escapeHtml(npc.kind)}" placeholder="Boss, Elite..." oninput="updateNpcField(${idx}, 'kind', this.value)" class="w-full p-1 mt-1 border rounded normal-case tracking-normal">
                        </label>
                        <label class="text-xs uppercase tracking-widest text-zinc-400">Nível
                            <input type="number" min="0" value="${npc.level}" oninput="updateNpcField(${idx}, 'level', this.value)" class="w-full p-1 mt-1 text-center border rounded">
                        </label>
                        <label class="text-xs uppercase tracking-widest text-zinc-400">Elemento
                            <select onchange="updateNpcField(${idx}, 'element', this.value)" class="w-full p-1 mt-1 border rounded normal-case tracking-normal">
                                ${allElementsList.map(el => `<option value="${el}" ${el === npc.element ? 'selected' : ''}>${el}</option>`).join('')}
                            </select>
                        </label>
                        <label class="text-xs uppercase tracking-widest text-zinc-400">PP Máx.
                            <input type="number" min="0" value="${npc.maxPp}" oninput="updateNpcField(${idx}, 'maxPp', this.value)" class="w-full p-1 mt-1 text-center border rounded">
                        </label>
                    </div>
                    <textarea rows="4" placeholder="Descrição, lore, comportamento, fraquezas narrativas..." oninput="updateNpcField(${idx}, 'lore', this.value); autoGrowTextarea(this)" class="monster-text">${escapeHtml(npc.lore)}</textarea>
                </div>
            </div>

            <div>
                <h3 class="monster-title text-2xl text-white mb-2">Atributos</h3>
                <div class="grid grid-cols-2 md:grid-cols-4 gap-3">${attrs}</div>
            </div>

            <div>
                <div class="flex justify-between items-center mb-2">
                    <h3 class="monster-title text-2xl text-white">Habilidades &amp; Ataques</h3>
                    <button type="button" onclick="addNpcAbility(${idx})" class="px-3 py-1 text-xs uppercase tracking-wider border border-zinc-600 hover:border-white rounded font-bold">+ Adicionar</button>
                </div>
                <div class="space-y-3">${abilities || '<p class="text-sm italic text-zinc-500">Nenhuma habilidade ainda.</p>'}</div>
            </div>
        </div>
    `;
}

// ================= REAL-TIME ROLL LOGS =================
window.pushRollLogToCloud = async function(logEntry) {
    await authReady;
    try {
        await addDoc(collection(db, "roll_logs"), {
            ...logEntry,
            timestamp: Date.now()
        });
    } catch (e) {
        console.error("Erro ao registrar rolagem:", e);
    }
};
