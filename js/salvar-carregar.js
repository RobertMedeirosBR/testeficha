'use strict';
// Ler/escrever a ficha, importar/exportar JSON, limpar ficha e lista de fichas do Mestre.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= SERIALIZATION, JSON IMPORT/EXPORT & MASTER RENDER =================
function getCharacterData() {
    let skillsData = {};
    for (const skills of Object.values(window.skillsConfig)) {
        skills.forEach(skill => {
            const safeId = getSafeSkillId(skill);
            const input = document.getElementById(safeId);
            skillsData[safeId] = input ? parseInt(input.value, 10) || 0 : 0;
        });
    }

    return {
        charName: document.getElementById('char-name').value,
        pinHash: window.currentPinHash || '', // só o hash; o PIN nunca é salvo
        playerName: document.getElementById('player-name').value,
        charRace: document.getElementById('char-race').value,
        charOrigin: document.getElementById('char-origin').value,
        charPortrait: getPortraitUrl(),
        charLevel: document.getElementById('char-level').value,
        entityPath: document.getElementById('entity-path').value,
        charElement: document.getElementById('char-element').value,
        currentPv: document.getElementById('current-pv').value,
        currentPp: document.getElementById('current-pp').value,
        currentShield: document.getElementById('current-shield').value,
        statusEffects: window.activeStatusEffects,
        attrVigor: document.getElementById('attr-vigor').value,
        attrDestreza: document.getElementById('attr-destreza').value,
        attrMente: document.getElementById('attr-mente').value,
        attrDeterminacao: document.getElementById('attr-determinacao').value,
        skills: skillsData,
        kits: window.characterKits,
        activeKitId: window.activeKitId,
        kitLibraryUnlocked: !!window.kitLibraryUnlocked,
        rollHistory: window.rollHistory,
        inventoryItems: window.inventoryItems.filter(i => i.name.trim() || i.desc.trim()),
        inventory: document.getElementById('char-inventory').value,
        notes: document.getElementById('char-notes').value
    };
}

function loadCharacterData(data) {
    if (!data) return;
    // Formato padrão (js/nuvem.js): nenhum campo sobra da ficha que estava na tela antes.
    data = canonFicha(data);
    document.getElementById('char-name').value = data.charName || '';
    window.currentPinHash = typeof data.pinHash === 'string' ? data.pinHash : '';
    document.getElementById('player-name').value = data.playerName || '';
    document.getElementById('char-race').value = data.charRace || '';
    document.getElementById('char-origin').value = data.charOrigin || '';
    setPortraitSource(data.charPortrait || '');
    document.getElementById('char-level').value = data.charLevel || '1';
    loadKitLibraryFromData(data);
    applyActiveKitToSheet();

    document.getElementById('attr-vigor').value = data.attrVigor !== undefined ? data.attrVigor : '1';
    document.getElementById('attr-destreza').value = data.attrDestreza !== undefined ? data.attrDestreza : '1';
    document.getElementById('attr-mente').value = data.attrMente !== undefined ? data.attrMente : '1';
    document.getElementById('attr-determinacao').value = data.attrDeterminacao !== undefined ? data.attrDeterminacao : '1';
    
    calculateVitals();
    updateElementInfoUI();

    document.getElementById('current-pv').value = data.currentPv !== undefined ? data.currentPv : document.getElementById('max-pv').innerText;
    document.getElementById('current-pp').value = data.currentPp !== undefined ? data.currentPp : document.getElementById('max-pp').innerText;
    document.getElementById('current-shield').value = data.currentShield !== undefined ? data.currentShield : '0';

    window.activeStatusEffects = Array.isArray(data.statusEffects) ? data.statusEffects : [];
    renderStatusEffects();

    window.rollHistory = Array.isArray(data.rollHistory) ? data.rollHistory.slice(0, ROLL_HISTORY_LIMIT) : [];
    renderRollHistory();

    if (data.skills) {
        for (const [sId, sVal] of Object.entries(data.skills)) {
            const input = document.getElementById(sId);
            if (input) input.value = sVal;
        }
    }

    window.inventoryItems = data.inventoryItems;
    renderInventory();
    syncInventoryMirror();
    document.getElementById('char-notes').value = data.notes || '';

    validateAttributes();
    validateSkills();
    updateVitalProgressBars();
    if (window.isEditingKit) renderKitEditorInputs();
    renderKitLibrary();
    renderKitShowroom();
}

// Valores digitados nos campos "Valor" do painel do Mestre (data-keep): sobrevivem a um redesenho.
const keptValues = new Map();
function keptValue(id, fallback) {
    return keptValues.has(id) ? keptValues.get(id) : fallback;
}
document.addEventListener('input', (e) => {
    if (!e.target.hasAttribute || !e.target.hasAttribute('data-keep')) return;
    const value = parseInt(e.target.value, 10);
    if (value > 0) keptValues.set(e.target.id, value); else keptValues.delete(e.target.id);
});

function renderMasterPlayersList() {
    const listDiv = document.getElementById('master-players-list');
    if (!window.importedPlayers || window.importedPlayers.length === 0) {
        listDiv.innerHTML = '<p class="text-zinc-500 text-sm italic">Nenhuma ficha encontrada na nuvem.</p>';
        renderAbsentPlayers();
        return;
    }
    renderAbsentPlayers();

    // Só redesenha os cartões que mudaram: uma rolagem de um jogador não pode tirar o Mestre do
    // campo que está usando no cartão de outro.
    // IDs antigos com caracteres perigosos (aspas, <, >) não são mostrados: iriam parar dentro de onclick.
    const players = window.importedPlayers.filter(p => isValidCharId(p.firestoreId) && !isAbsent(p.firestoreId));
    const names = players.map(p => p.charName);
    const oldCards = [...listDiv.children];
    const sameList = oldCards.length === players.length && players.every((p, i) => oldCards[i].dataset.fichaId === p.firestoreId);
    if (!sameList) listDiv.innerHTML = players.length ? '' : '<p class="text-zinc-500 text-sm italic">Todos estão marcados como ausentes.</p>';
    players.forEach((p, i) => {
        const cardKey = `p:${p.firestoreId}`;
        const { maxPv, maxPp } = calculateMaxVitalsForData(p.charLevel, p.entityPath, p.attrVigor, p.attrMente);
        const curPv = p.currentPv !== undefined ? p.currentPv : maxPv;
        const curPp = p.currentPp !== undefined ? p.currentPp : maxPp;
        const curShield = p.currentShield !== undefined ? p.currentShield : 0;
        const stepId = `step-${p.firestoreId}`;
        const statusSelectId = `master-st-${p.firestoreId}`;

        const statusTags = Array.isArray(p.statusEffects) && p.statusEffects.length > 0
            ? p.statusEffects.map((s, idx) => `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] border border-zinc-700 bg-zinc-900 rounded text-white">
                    ${statusIcon(s, 12)}${escapeHtml(s)}
                    <button type="button" onclick="masterRemoveStatusFromPlayer('${p.firestoreId}', ${idx})" class="text-red-400 hover:text-white font-bold">✕</button>
                </span>
            `).join(' ')
            : '<span class="text-[11px] text-zinc-600 italic">Sem condições ativas</span>';

        const card = document.createElement('div');
        card.className = 'master-card';
        card.dataset.fichaId = p.firestoreId;
        const row = masterRowHtml({
            key: cardKey,
            name: p.charName || 'Sem Nome',
            detail: hasSameName(p.charName, names) ? `ID: ${p.firestoreId}${p.playerName ? ` · ${p.playerName}` : ''}` : p.playerName || p.firestoreId,
            imageHtml: isImageSource(p.charPortrait) ? `<img ${imgSrcAttr(p.charPortrait)} alt="" class="master-row-img" onerror="this.remove()">` : '',
            tags: Array.isArray(p.statusEffects) ? p.statusEffects : [],
            vitals: [
                { label: 'PV', cur: curPv, max: maxPv, fill: 'red' },
                { label: 'PP', cur: curPp, max: maxPp, fill: 'blue' },
                { label: 'Escudo', cur: curShield }
            ]
        });
        const html = !openMasterCards.has(cardKey) ? row : `${row}<div class="master-card-body">
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                <div class="flex items-center gap-1.5">
                    <label class="text-[10px] uppercase text-zinc-400">Valor:</label>
                    <input type="number" id="${stepId}" value="10" data-keep min="1" class="w-16 p-1 text-center text-xs border rounded">
                </div>

                <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                    <span class="text-xs text-red-400 font-bold uppercase">PV: ${curPv}/${maxPv}</span>
                    <div class="flex gap-1">
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentPv', -(parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-red-900 text-red-300 hover:bg-red-950 rounded font-bold">-PV</button>
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentPv', (parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-green-900 text-green-300 hover:bg-green-950 rounded font-bold">+PV</button>
                    </div>
                </div>

                <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                    <span class="text-xs text-amber-300 font-bold uppercase">Escudo: ${curShield}</span>
                    <div class="flex gap-1">
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentShield', -(parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-zinc-700 text-zinc-300 rounded font-bold">-</button>
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentShield', (parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-amber-900 text-amber-300 hover:bg-amber-950 rounded font-bold">+</button>
                    </div>
                </div>

                <div class="border border-zinc-900 p-2 rounded flex justify-between items-center">
                    <span class="text-xs text-blue-400 font-bold uppercase">PP: ${curPp}/${maxPp}</span>
                    <div class="flex gap-1">
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentPp', -(parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-blue-900 text-blue-300 hover:bg-blue-950 rounded font-bold">-PP</button>
                        <button type="button" onclick="masterQuickAdjustVitals('${p.firestoreId}', 'currentPp', (parseInt(document.getElementById('${stepId}').value,10)||1))" class="px-2 py-1 text-xs border border-zinc-700 text-zinc-200 hover:border-white rounded font-bold">+PP</button>
                    </div>
                </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap gap-1 items-center">
                    <span class="text-[10px] uppercase text-zinc-500 mr-1">Status/DoTs:</span>
                    ${statusTags}
                </div>
                <select id="${statusSelectId}" onchange="masterAddStatusToPlayer('${p.firestoreId}', '${statusSelectId}')" class="text-xs p-1 border rounded">
                    <option value="">+ Aplicar Condição/DoT...</option>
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
                    <option value="Escudo Ativo">Escudo Ativo</option>
                </select>
            </div>

            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                <p class="text-sm text-zinc-400">ID: ${escapeHtml(p.firestoreId)} · Nível ${escapeHtml(p.charLevel || '1')} · ${escapeHtml(p.entityPath || 'N/A')} · ${escapeHtml(p.charElement || 'Físico')}</p>
                <div class="flex flex-wrap gap-2 w-full sm:w-auto">
                    <button type="button" onclick="fetchAndLoadCharacterById('${p.firestoreId}', 'player')" class="flex-1 sm:flex-none px-3 py-1 text-xs uppercase tracking-wider border border-zinc-600 bg-zinc-900 hover:border-white rounded font-bold">Ficha</button>
                    <button type="button" onclick="fetchAndLoadCharacterById('${p.firestoreId}', 'kit')" class="flex-1 sm:flex-none px-3 py-1 text-xs uppercase tracking-wider border border-zinc-600 bg-zinc-900 hover:border-white rounded font-bold">Ver Kit</button>
                    <button type="button" onclick="masterToggleKitLibrary('${p.firestoreId}')" title="${p.kitLibraryUnlocked ? 'O jogador vê e troca as formas dele. Clique para esconder.' : 'O jogador só vê o kit ativo. Clique para liberar a biblioteca de formas.'}" class="px-3 py-1 text-xs uppercase tracking-wider border ${p.kitLibraryUnlocked ? 'border-accent text-accent' : 'border-zinc-700 hover:border-white'} rounded font-bold">${p.kitLibraryUnlocked ? 'Formas: Liberadas' : 'Formas: Ocultas'}</button>
                    <button type="button" onclick="setPlayerAbsent('${p.firestoreId}', true)" title="Sai desta lista e do + Puxar Jogadores. A ficha não é apagada." class="px-3 py-1 text-xs uppercase tracking-wider border border-zinc-700 hover:border-white rounded font-bold">Faltou</button>
                    <button type="button" onclick="masterDeleteCharacter('${p.firestoreId}')" class="px-3 py-1 text-xs uppercase tracking-wider border border-red-900 text-red-400 bg-red-950/40 hover:bg-red-950 rounded font-bold">Apagar</button>
                </div>
            </div>
        </div>`;
        if (sameList && oldCards[i].sourceHtml === html) return;
        card.sourceHtml = html;
        card.innerHTML = html;
        const stepInput = card.querySelector(`[id="${stepId}"]`);
        if (stepInput) stepInput.value = keptValue(stepId, 10);
        const typingHere = document.activeElement && document.activeElement.id === stepId;
        if (sameList) oldCards[i].replaceWith(card); else listDiv.appendChild(card);
        if (typingHere && stepInput) stepInput.focus();
    });
}

function renderMasterRollLogs(logs) {
    const container = document.getElementById('master-roll-logs');
    if (!container) return;
    if (!logs || logs.length === 0) {
        container.innerHTML = '<p class="text-zinc-500 text-xs italic">Nenhuma rolagem registrada ainda.</p>';
        return;
    }
    container.innerHTML = '';
    logs.forEach(log => {
        const date = log.timestamp ? new Date(log.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
        const isHighlight = String(log.type || '').includes('CRÍTICO') || String(log.type || '').includes('QUEBRA');
        const div = document.createElement('div');
        div.className = `border-b border-zinc-900 pb-2 text-xs space-y-0.5 ${isHighlight ? 'bg-amber-950/20 p-1.5 rounded border border-amber-800/50' : ''}`;
        div.innerHTML = `
            <div class="flex justify-between text-zinc-400">
                <strong class="text-white">${escapeHtml(log.charName || 'Jogador')}</strong>
                <span>${date}</span>
            </div>
            <div class="text-zinc-300">
                <span class="uppercase text-[10px] px-1.5 py-0.5 ${isHighlight ? 'bg-amber-900/60 border-amber-500 text-amber-200' : 'bg-zinc-900 border-zinc-700'} border rounded mr-1">${escapeHtml(log.type || 'Rolagem')}</span>
                <strong>${escapeHtml(log.title || '')}</strong>
            </div>
            <div class="text-zinc-400 text-[11px]">${escapeHtml(log.details || '')}</div>
        `;
        container.appendChild(div);
    });
}

window.exportJSON = function() {
    const data = getCharacterData();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr);
    dlAnchorElem.setAttribute("download", (data.charName || 'ficha') + ".json");
    dlAnchorElem.click();
    showToast("Arquivo JSON exportado!", "info");
};

window.triggerImportJSON = function() {
    document.getElementById('json-import-input').click();
};

window.handleImportJSON = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    // Importar abre sempre uma ficha nova, sem ID: nunca grava por cima da que está aberta.
    reader.onload = async function(e) {
        event.target.value = '';
        let imported;
        try {
            imported = JSON.parse(e.target.result);
            if (!imported || typeof imported !== 'object' || Array.isArray(imported)) throw new Error('não é uma ficha');
        } catch (err) {
            console.error(err);
            showToast("Arquivo JSON inválido.", "error");
            return;
        }
        if (!(await confirmLeaveFicha())) return;
        unlinkFicha();
        document.getElementById('char-id').value = '';
        loadCharacterData({ ...imported, pinHash: '' });
        updatePinUI();
        autoSaveLocal();
        showToast("Ficha importada neste aparelho. Digite um ID no topo e clique em Salvar para guardar na nuvem.", "success");
    };
    reader.readAsText(file);
};

window.resetData = async function(skipConfirm = false) {
    // Numa ficha da nuvem, primeiro salva o que falta: limpar a tela não apaga nem estraga a ficha.
    const linked = window.cloudLinkedId;
    const ok = skipConfirm ? true : linked
        ? await askConfirm(`Tirar a ficha '${linked}' da tela? Ela continua salva na nuvem.`) && await confirmLeaveFicha()
        : await askConfirm("Tem certeza que quer limpar todos os campos da ficha e do kit atual?");
    if (ok) {
        unlinkFicha();
        document.getElementById('char-id').value = '';
        // Só a ficha e o kit: o painel do Mestre não pode ficar em branco.
        document.querySelectorAll('#view-player, #view-kit').forEach(view => {
            view.querySelectorAll('input[type="text"], input[type="number"], textarea').forEach(el => { el.value = ''; });
        });
        document.getElementById('char-level').value = '1';
        document.getElementById('attr-vigor').value = '1';
        document.getElementById('attr-destreza').value = '1';
        document.getElementById('attr-mente').value = '1';
        document.getElementById('attr-determinacao').value = '1';
        document.getElementById('current-shield').value = '0';
        window.activeStatusEffects = [];
        // Ficha nova: sem PIN e sem ligação a nenhuma ficha da nuvem.
        window.currentPinHash = '';
        resetKitLibrary();
        applyActiveKitToSheet();
        renderKitLibrary();
        setPortraitSource('');
        document.getElementById('portrait-upload-status').textContent = '';
        window.rollHistory = [];
        renderRollHistory();
        window.inventoryItems = [];
        renderInventory();
        localStorage.removeItem('jornada_rpg_draft');
        renderSkillsInputs();
        renderStatusEffects();
        calculateVitals();
        updateElementInfoUI();
        document.getElementById('current-pv').value = document.getElementById('max-pv').innerText;
        document.getElementById('current-pp').value = document.getElementById('max-pp').innerText;
        validateAttributes();
        validateSkills();
        updateVitalProgressBars();
        if (window.isEditingKit) renderKitEditorInputs();
        renderKitShowroom();
        updatePinUI();
        if (!skipConfirm) showToast(linked ? `Tela limpa. A ficha '${linked}' continua salva na nuvem.` : "Campos limpos!", "info");
    }
};

// ================= MENU "MAIS" =================
// Fecha ao escolher uma opção, ao tocar fora ou com Esc.
document.addEventListener('click', (e) => {
    const menu = document.getElementById('more-menu');
    if (menu.open && !e.target.closest('#more-menu summary')) menu.open = false;
});
document.addEventListener('keydown', (e) => {
    const menu = document.getElementById('more-menu');
    if (e.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
});
