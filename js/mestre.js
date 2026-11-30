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
        if (snap.exists()) {
            const data = snap.data();
            if (data.initiativeState) window.initiativeState = data.initiativeState;
            if (Array.isArray(data.masterNpcs)) window.masterNpcs = data.masterNpcs;
        }
        renderInitiativeList();
        renderMasterNpcsList();
    }, (e) => console.error("Erro ao ouvir estado de combate:", e));
}

async function saveMasterCombatState() {
    if (!isMasterSession) return;
    try {
        await setDoc(doc(db, "config", "combat_state"), {
            initiativeState: window.initiativeState,
            masterNpcs: window.masterNpcs
        }, { merge: true });
    } catch (e) {
        console.error("Erro ao salvar estado de combate:", e);
    }
}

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

// Smart Vitals adjustment: -PV damages Shield first before HP!
window.masterQuickAdjustVitals = async function(charId, field, delta) {
    if (!requireMaster()) return;
    const playerObj = window.importedPlayers.find(p => p.firestoreId === charId);
    if (!playerObj) return;

    let updates = {};
    if (field === 'currentPv' && delta < 0) {
        const damage = Math.abs(delta);
        let curShield = parseInt(playerObj.currentShield, 10) || 0;
        let curPv = parseInt(playerObj.currentPv, 10) || 0;

        if (curShield > 0) {
            if (curShield >= damage) {
                curShield -= damage;
                updates.currentShield = String(curShield);
                showToast(`${charId}: Escudo absorveu ${damage} de dano! (Escudo: ${curShield})`, "info");
            } else {
                const leftover = damage - curShield;
                curShield = 0;
                curPv = Math.max(0, curPv - leftover);
                updates.currentShield = "0";
                updates.currentPv = String(curPv);
                showToast(`${charId}: Escudo quebrado! Sofreu ${leftover} no PV (PV: ${curPv})`, "info");
            }
        } else {
            curPv = Math.max(0, curPv - damage);
            updates.currentPv = String(curPv);
            showToast(`${charId}: PV alterado para ${curPv}`, "info");
        }
    } else {
        let currentVal = parseInt(playerObj[field], 10) || 0;
        let newVal = Math.max(0, currentVal + delta);
        updates[field] = String(newVal);
        const labelMap = { currentPv: 'PV', currentPp: 'PP', currentShield: 'Escudo' };
        showToast(`${charId}: ${labelMap[field] || field} alterado para ${newVal}`, "info");
    }

    try {
        await updateDoc(doc(db, "characters", charId), updates);
    } catch (e) {
        console.error("Erro ao atualizar vitais:", e);
    }
};

window.masterAddStatusToPlayer = async function(charId, selectId) {
    if (!requireMaster()) return;
    const selectEl = document.getElementById(selectId);
    if (!selectEl || !selectEl.value) return;
    const statusVal = selectEl.value;
    selectEl.value = "";

    const playerObj = window.importedPlayers.find(p => p.firestoreId === charId);
    if (!playerObj) return;

    const currentList = Array.isArray(playerObj.statusEffects) ? [...playerObj.statusEffects] : [];
    if (!currentList.includes(statusVal)) {
        currentList.push(statusVal);
        try {
            await updateDoc(doc(db, "characters", charId), { statusEffects: currentList });
            showToast(`Efeito '${statusVal}' aplicado em ${charId}`, "info");
        } catch (e) {
            console.error(e);
        }
    }
};

window.masterRemoveStatusFromPlayer = async function(charId, statusIndex) {
    if (!requireMaster()) return;
    const playerObj = window.importedPlayers.find(p => p.firestoreId === charId);
    if (!playerObj || !Array.isArray(playerObj.statusEffects)) return;

    const currentList = [...playerObj.statusEffects];
    currentList.splice(statusIndex, 1);
    try {
        await updateDoc(doc(db, "characters", charId), { statusEffects: currentList });
    } catch (e) {
        console.error(e);
    }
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
    window.importedPlayers.forEach(p => {
        const cName = p.charName || p.firestoreId;
        const exists = window.initiativeState.list.some(item => item.name === cName);
        if (!exists) {
            window.initiativeState.list.push({ name: cName, init: 10 });
        }
    });
    renderInitiativeList();
    saveMasterCombatState();
    showToast("Jogadores adicionados à fila de iniciativa!", "success");
};

window.sortInitiativeList = function() {
    window.initiativeState.list.sort((a, b) => b.init - a.init);
    window.initiativeState.turnIndex = 0;
    renderInitiativeList();
    saveMasterCombatState();
};

window.moveInitiativeItem = function(idx, dir) {
    const list = window.initiativeState.list;
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const temp = list[idx];
    list[idx] = list[target];
    list[target] = temp;
    renderInitiativeList();
    saveMasterCombatState();
};

window.removeInitiativeItem = function(idx) {
    window.initiativeState.list.splice(idx, 1);
    if (window.initiativeState.turnIndex >= window.initiativeState.list.length) {
        window.initiativeState.turnIndex = 0;
    }
    renderInitiativeList();
    saveMasterCombatState();
};

window.nextInitiativeTurn = function() {
    const len = window.initiativeState.list.length;
    if (len === 0) return;
    window.initiativeState.turnIndex++;
    if (window.initiativeState.turnIndex >= len) {
        window.initiativeState.turnIndex = 0;
        window.initiativeState.round = (window.initiativeState.round || 1) + 1;
    }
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

    const container = document.getElementById('master-initiative-list');
    if (!container) return;

    const list = window.initiativeState.list || [];
    if (list.length === 0) {
        container.innerHTML = '<p class="text-xs text-zinc-500 italic">Fila vazia. Adicione combatentes ou clique em "+ Puxar Jogadores".</p>';
        return;
    }

    container.innerHTML = list.map((item, idx) => {
        const isCurrent = idx === window.initiativeState.turnIndex;
        return `
            <div class="flex justify-between items-center p-2 rounded border transition ${isCurrent ? 'border-white bg-zinc-900' : 'border-zinc-900 bg-black/60'}">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold ${isCurrent ? 'text-amber-300' : 'text-zinc-500'}">${isCurrent ? '▶ TURNO' : `#${idx + 1}`}</span>
                    <span class="text-sm font-bold text-white">${escapeHtml(item.name)}</span>
                </div>
                <div class="flex items-center gap-1.5">
                    <input type="number" value="${item.init}" onchange="window.initiativeState.list[${idx}].init = parseInt(this.value,10)||0; saveMasterCombatState();" class="w-14 p-1 text-center text-xs border rounded">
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
    window.masterNpcs.push({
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
    });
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

    container.innerHTML = window.masterNpcs.map((npc, idx) => {
        const stepId = `npc-step-${idx}`;
        const statusSelId = `npc-st-sel-${idx}`;
        const maxPosture = npc.maxPosture !== undefined ? npc.maxPosture : 5;
        const curPosture = npc.posture !== undefined ? npc.posture : maxPosture;
        const isBroken = maxPosture > 0 && curPosture === 0;
        const weaknesses = Array.isArray(npc.weaknesses) ? npc.weaknesses : [];
        const resistances = Array.isArray(npc.resistances) ? npc.resistances : [];
        const maxPv = npc.maxPv || Math.max(npc.pv || 500, 1);
        const pvPct = Math.max(0, Math.min(100, Math.round(((npc.pv || 0) / maxPv) * 100)));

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

        return `
            <div class="border border-zinc-800 p-4 rounded bg-black space-y-4 ${isBroken ? 'enemy-guard-broken' : ''}">
                <!-- Header: Name & Max PV / Max Posture -->
                <div class="flex flex-wrap justify-between items-center gap-2 border-b border-zinc-900 pb-3">
                    <div class="flex items-center gap-2 flex-1">
                        <input type="text" value="${escapeHtml(npc.name)}" onchange="window.masterNpcs[${idx}].name = this.value; saveMasterCombatState();" class="p-1.5 text-sm font-bold border rounded w-full sm:w-56">
                        ${isBroken ? `<span class="px-2.5 py-1 text-[10px] uppercase tracking-widest bg-amber-500 text-black font-bold rounded animate-pulse">💥 GUARDA QUEBRADA (VULNERÁVEL)</span>` : ''}
                    </div>
                    <div class="flex items-center gap-2">
                        <label class="text-[10px] uppercase text-zinc-400">PV Máx:</label>
                        <input type="number" value="${maxPv}" min="1" onchange="window.masterNpcs[${idx}].maxPv = parseInt(this.value,10)||500; renderMasterNpcsList(); saveMasterCombatState();" class="w-20 p-1 text-center text-xs border rounded">
                        <label class="text-[10px] uppercase text-zinc-400">Cubos Postura:</label>
                        <input type="number" value="${maxPosture}" min="0" max="20" onchange="updateNpcMaxPosture(${idx}, this.value)" class="w-14 p-1 text-center text-xs border rounded">
                        <button type="button" onclick="removeMasterNpc(${idx})" class="px-2.5 py-1 text-xs border border-red-900 text-red-400 hover:bg-red-950 rounded font-bold">Apagar</button>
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

                <!-- Vitals Controls & HP Bar -->
                <div class="space-y-2 pt-1">
                    <div class="vital-bar-bg">
                        <div class="vital-bar-fill bg-red-600" style="width: ${pvPct}%;"></div>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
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
                        <div class="flex items-center justify-end gap-1.5">
                            <span class="text-[10px] uppercase text-zinc-400">Dano/Cura:</span>
                            <input type="number" id="${stepId}" value="25" min="1" class="w-16 p-1 text-center text-xs border rounded">
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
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
