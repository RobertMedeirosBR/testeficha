'use strict';
// Configurações globais, salvamento automático e salvar/carregar/apagar fichas na nuvem.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= GLOBAL SETTINGS & REALTIME SYNC =================
async function loadGlobalSettings() {
    try {
        const docRef = doc(db, "config", "settings");
        onSnapshot(docRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                if (data.maxAttr !== undefined) window.currentGlobalMaxAttr = data.maxAttr;
                if (data.maxSkill !== undefined) window.currentGlobalMaxSkill = data.maxSkill;
                updateLimitsUI();
                setPathColorsFromCloud(data.pathColors); // cores dos Caminhos (js/cores.js)
            }
        });
    } catch (e) {
        console.error("Erro ao carregar configurações globais:", e);
    }
}

function subscribeToCharacterRealtime(charId) {
    if (charRealtimeUnsubscribe) {
        charRealtimeUnsubscribe();
        charRealtimeUnsubscribe = null;
    }
    if (!charId) return;

    const indicator = document.getElementById('live-sync-indicator');
    if (indicator) {
        indicator.classList.remove('hidden');
        indicator.classList.add('flex');
    }

    const docRef = doc(db, "characters", charId);
    charRealtimeUnsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
            const cloudData = docSnap.data();
            const activeEl = document.activeElement ? document.activeElement.id : '';
            if (activeEl !== 'current-pv' && cloudData.currentPv !== undefined) {
                document.getElementById('current-pv').value = cloudData.currentPv;
            }
            if (activeEl !== 'current-pp' && cloudData.currentPp !== undefined) {
                document.getElementById('current-pp').value = cloudData.currentPp;
            }
            if (activeEl !== 'current-shield' && cloudData.currentShield !== undefined) {
                document.getElementById('current-shield').value = cloudData.currentShield;
            }
            if (Array.isArray(cloudData.statusEffects)) {
                window.activeStatusEffects = cloudData.statusEffects;
                renderStatusEffects();
            }
            // Mudanças do Mestre na biblioteca (liberar formas, nova forma, trocar forma).
            // Ignora ecos das próprias gravações e não pisa em edições locais ainda por salvar.
            if (!docSnap.metadata.hasPendingWrites && !cloudAutoSaveTimer) {
                // PIN criado/trocado/removido noutro aparelho.
                if ((cloudData.pinHash || '') !== window.currentPinHash) {
                    window.currentPinHash = cloudData.pinHash || '';
                    updatePinUI();
                }
                const unlockChanged = !!cloudData.kitLibraryUnlocked !== !!window.kitLibraryUnlocked;
                window.kitLibraryUnlocked = !!cloudData.kitLibraryUnlocked;
                const cloudKits = Array.isArray(cloudData.kits) ? cloudData.kits : null;
                const cloudActive = cloudKits ? cloudKits.find(k => k.id === cloudData.activeKitId) : null;
                const formChanged = cloudActive && (
                    cloudActive.path !== window.characterKit.path ||
                    cloudActive.element !== window.characterKit.element ||
                    (cloudActive.pathChosen !== undefined && !!cloudActive.pathChosen !== !!window.characterKit.pathChosen));
                if (cloudKits && (cloudData.activeKitId !== window.activeKitId || cloudKits.length !== window.characterKits.length || formChanged)) {
                    loadKitLibraryFromData(cloudData);
                    applyActiveKitToSheet();
                    refreshKitViews();
                } else if (unlockChanged) {
                    renderKitLibrary();
                }
            }
            updateVitalProgressBars();
            renderKitShowroom();
        }
    }, (e) => console.error("Erro na sincronização ao vivo da ficha:", e));
}

// ================= AUTO-SAVE LOCAL & DEBOUNCED CLOUD SAVE =================
window.autoSaveLocal = function() {
    try {
        const draft = getCharacterData();
        draft.charId = document.getElementById('char-id').value.trim();
        draft.cloudLinkedId = window.cloudLinkedId || ''; // para não "adotar" um ID que foi só digitado
        localStorage.setItem('jornada_rpg_draft', JSON.stringify(draft));
    } catch (e) {
        console.error("Erro no auto-save local:", e);
    }
};

window.markDirtyAndSave = function() {
    autoSaveLocal();
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) return;

    const dirtyBadge = document.getElementById('cloud-dirty-indicator');
    if (dirtyBadge) {
        dirtyBadge.classList.remove('hidden');
        dirtyBadge.classList.add('flex');
    }

    if (cloudAutoSaveTimer) clearTimeout(cloudAutoSaveTimer);
    cloudAutoSaveTimer = setTimeout(async () => {
        cloudAutoSaveTimer = null;
        await saveToCloud(true);
        if (dirtyBadge) {
            dirtyBadge.classList.add('hidden');
            dirtyBadge.classList.remove('flex');
        }
    }, 2000);
};

function restoreLocalDraft() {
    try {
        const raw = localStorage.getItem('jornada_rpg_draft');
        if (!raw) return;
        const draft = JSON.parse(raw);
        if (draft) {
            if (draft.charId) document.getElementById('char-id').value = draft.charId;
            loadCharacterData(draft);
            // Rascunhos antigos (sem cloudLinkedId) já salvavam nesse ID; os novos dizem se estão ligados.
            const linked = draft.cloudLinkedId === undefined ? (draft.charId || '') : draft.cloudLinkedId;
            window.cloudLinkedId = linked === draft.charId ? linked : '';
            updatePinUI();
            if (window.cloudLinkedId) subscribeToCharacterRealtime(window.cloudLinkedId);
        }
    } catch (e) {
        console.error("Erro ao restaurar rascunho local:", e);
    }
}

// ================= CLOUD SAVE / LOAD / DELETE =================
window.saveToCloud = async function(silent = false) {
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) {
        if (!silent) showToast("Digite um ID de Personagem único para salvar na nuvem!", "error");
        return;
    }
    if (!isValidCharId(charId)) {
        showToast("O ID só pode ter letras, números, espaços, - e _ (máx. 40).", "error");
        return;
    }
    // PIN e trava contra salvar por cima de outra ficha (js/acesso.js).
    if (!(await canSaveToCloud(charId, silent))) return;
    try {
        const data = getCharacterData();
        const sizeKb = Math.round(getFichaSizeBytes(data) / 1024);
        if (sizeKb * 1024 > FICHA_MAX_BYTES) {
            // Mostra mesmo no salvamento automático: senão a ficha deixaria de salvar sem aviso.
            showToast(`A ficha está com ${sizeKb} KB e passou do limite (~950 KB). Remova uma imagem ou troque-a por um link.`, "error");
            return;
        }
        await setDoc(doc(db, "characters", charId), data);
        autoSaveLocal();
        subscribeToCharacterRealtime(charId);
        const dirtyBadge = document.getElementById('cloud-dirty-indicator');
        if (dirtyBadge) {
            dirtyBadge.classList.add('hidden');
            dirtyBadge.classList.remove('flex');
        }
        if (!silent) showToast(`Ficha '${charId}' salva na nuvem!`, "success");
    } catch (e) {
        console.error(e);
        if (!silent) showToast("Erro ao salvar na nuvem.", "error");
    }
};

window.loadFromCloud = async function() {
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) {
        showToast("Digite o ID do Personagem para carregar.", "error");
        return;
    }
    await fetchAndLoadCharacterById(charId);
};

window.fetchAndLoadCharacterById = async function(charId, targetTab = 'player') {
    try {
        const docRef = doc(db, "characters", charId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            loadCharacterData(docSnap.data());
            document.getElementById('char-id').value = charId;
            window.cloudLinkedId = charId;
            updatePinUI();
            autoSaveLocal();
            subscribeToCharacterRealtime(charId);
            switchTab(targetTab);
            showToast(`Ficha '${charId}' carregada e sincronizada ao vivo!`, "success");
        } else {
            showToast("Nenhum personagem encontrado com este ID.", "error");
        }
    } catch (e) {
        console.error(e);
        showToast("Erro ao carregar ficha da nuvem.", "error");
    }
};

window.deleteFromCloud = async function() {
    const charId = document.getElementById('char-id').value.trim();
    if (!charId) {
        showToast("Digite o ID do Personagem para apagar.", "error");
        return;
    }
    // Só apaga a ficha que está aberta na tela (e desbloqueada, se tiver PIN).
    if (!isMasterSession && window.cloudLinkedId !== charId) {
        showToast(`Abra a ficha '${charId}' primeiro (botão "Abrir Ficha") para poder apagá-la.`, "error");
        return;
    }
    if (!isFichaUnlocked()) {
        showToast("Esta ficha é protegida por PIN. Desbloqueie para apagar.", "error");
        return;
    }
    const ok = await askConfirm(`Tem certeza que quer apagar '${charId}' permanentemente da nuvem?`);
    if (ok) {
        try {
            await deleteDoc(doc(db, "characters", charId));
            showToast("Personagem apagado da nuvem.", "info");
            resetData(true);
        } catch (e) {
            console.error(e);
            showToast("Erro ao apagar personagem.", "error");
        }
    }
};
