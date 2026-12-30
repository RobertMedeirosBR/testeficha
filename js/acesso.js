'use strict';
// Acesso às fichas: lista "Abrir Ficha" e PIN por ficha. (Salvar e criar fichas: js/nuvem.js.)
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).
//
// O PIN não é segurança de banco (o Firestore continua aberto para as fichas, como
// combinado no grupo): serve para ninguém editar ou apagar a ficha errada sem querer.
// A ficha guarda só o "hash" do PIN; o PIN em si nunca é salvo.

// ================= ESTADO =================
window.currentPinHash = '';   // hash do PIN da ficha na tela ('' = sem PIN)
window.cloudLinkedId = '';    // ID da nuvem a que esta ficha corresponde (aberta, restaurada ou já salva)
const PIN_UNLOCK_KEY = 'jornada_pin_unlocked'; // { charId: pinHash } desbloqueadas neste aparelho
let lastLockWarning = 0;
let lastLockMessage = '';

async function hashPin(pin) {
    const bytes = new TextEncoder().encode('jornada-rpg-pin:' + pin);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function getUnlockedMap() {
    try { return JSON.parse(localStorage.getItem(PIN_UNLOCK_KEY)) || {}; } catch { return {}; }
}

function rememberUnlock(charId, pinHash) {
    const map = getUnlockedMap();
    if (pinHash) map[charId] = pinHash; else delete map[charId];
    localStorage.setItem(PIN_UNLOCK_KEY, JSON.stringify(map));
}

function currentCharId() {
    return document.getElementById('char-id').value.trim();
}

// Pode editar/salvar? Sem PIN, Mestre, ou desbloqueada neste aparelho.
function isFichaUnlocked() {
    if (!window.currentPinHash || isMasterSession) return true;
    return getUnlockedMap()[window.cloudLinkedId || currentCharId()] === window.currentPinHash;
}

// Aviso de "ficha bloqueada" sem repetir o MESMO aviso a cada salvamento automático.
function warnLocked(message) {
    if (message === lastLockMessage && Date.now() - lastLockWarning < 8000) return;
    lastLockWarning = Date.now();
    lastLockMessage = message;
    showToast(message, 'error');
}

// ================= BARRA DO PIN (topo da ficha) =================
function updatePinUI() {
    const bar = document.getElementById('pin-bar');
    if (!bar) return;
    const charId = currentCharId();
    const unlocked = isFichaUnlocked();
    document.body.classList.toggle('ficha-locked', !unlocked);
    renderTurnStrip(); // a ficha na tela pode ter mudado: é a vez dela?

    const linkedId = window.cloudLinkedId;
    if (!linkedId || charId !== linkedId) {
        bar.className = 'pin-bar';
        const idText = `<strong class="text-zinc-200">${escapeHtml(charId)}</strong>`;
        const text = linkedId
            ? `Você mudou o ID: as mudanças não estão sendo salvas. Volte para <strong class="text-zinc-200">${escapeHtml(linkedId)}</strong>, ou clique em Salvar para criar uma cópia com o novo ID.`
            : charId
                ? `Ficha ainda só neste aparelho. Clique em Salvar para guardar na nuvem como ${idText}.`
                : 'Ficha ainda só neste aparelho. Digite um ID no topo e clique em Salvar, ou use Abrir Ficha.';
        bar.innerHTML = `<span class="text-sm text-zinc-400">${text}</span>
            ${charId ? '<button type="button" onclick="saveToCloud()" class="pin-btn pin-btn-primary">Salvar</button>' : ''}`;
        return;
    }
    bar.className = 'pin-bar' + (unlocked ? '' : ' pin-bar-locked');
    if (!window.currentPinHash) {
        bar.innerHTML = `
            <span class="text-sm text-zinc-400">Ficha <strong class="text-zinc-200">${escapeHtml(charId)}</strong> sem PIN · qualquer um pode editar.</span>
            <button type="button" onclick="openPinModal()" class="pin-btn">🔒 Proteger com PIN</button>
        `;
    } else if (unlocked) {
        bar.innerHTML = `
            <span class="text-sm text-zinc-400">🔒 Protegida por PIN · ${isMasterSession && !getUnlockedMap()[charId] ? 'aberta pelo Mestre' : 'desbloqueada neste aparelho'}.</span>
            <span class="flex flex-wrap gap-2">
                <button type="button" onclick="openPinModal()" class="pin-btn">Trocar PIN</button>
                <button type="button" onclick="removePin()" class="pin-btn">Remover PIN</button>
                ${getUnlockedMap()[charId] ? '<button type="button" onclick="lockFicha()" class="pin-btn">Bloquear neste aparelho</button>' : ''}
            </span>
        `;
    } else {
        bar.innerHTML = `
            <span class="text-sm text-amber-200">🔒 Ficha protegida por PIN · só leitura neste aparelho.</span>
            <form class="flex gap-2" onsubmit="event.preventDefault(); unlockFicha();">
                <input type="password" id="pin-unlock-input" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="PIN" aria-label="PIN da ficha" class="w-24 p-1.5 text-center text-lg tracking-[0.4em] border rounded">
                <button type="submit" class="pin-btn pin-btn-primary">Desbloquear</button>
            </form>
        `;
    }
}

window.unlockFicha = async function() {
    const input = document.getElementById('pin-unlock-input');
    const pin = (input && input.value || '').trim();
    if (!/^\d{4}$/.test(pin)) {
        showToast('O PIN tem 4 números.', 'error');
        return;
    }
    if (await hashPin(pin) !== window.currentPinHash) {
        showToast('PIN errado.', 'error');
        input.value = '';
        input.focus();
        return;
    }
    rememberUnlock(currentCharId(), window.currentPinHash);
    updatePinUI();
    if (pendingFields().length) scheduleCloudSave(0);
    showToast('Ficha desbloqueada neste aparelho.', 'success');
};

window.lockFicha = function() {
    rememberUnlock(currentCharId(), '');
    updatePinUI();
    showToast('Ficha bloqueada neste aparelho.', 'info');
};

window.openPinModal = function() {
    if (!window.cloudLinkedId) {
        showToast('Salve a ficha na nuvem antes de criar um PIN.', 'error');
        return;
    }
    document.getElementById('pin-new').value = '';
    document.getElementById('pin-confirm').value = '';
    document.getElementById('pin-modal-error').textContent = '';
    document.getElementById('pin-modal').classList.remove('hidden');
    document.getElementById('pin-new').focus();
};

window.closePinModal = function() {
    document.getElementById('pin-modal').classList.add('hidden');
};

window.confirmSetPin = async function() {
    const pin = document.getElementById('pin-new').value.trim();
    const again = document.getElementById('pin-confirm').value.trim();
    const error = document.getElementById('pin-modal-error');
    if (!/^\d{4}$/.test(pin)) { error.textContent = 'O PIN precisa ter exatamente 4 números.'; return; }
    if (pin !== again) { error.textContent = 'Os dois PINs não são iguais.'; return; }
    closePinModal();
    if (await changePin(await hashPin(pin))) showToast('PIN salvo. Neste aparelho a ficha fica desbloqueada.', 'success');
};

// Troca o PIN e só confirma se a nuvem aceitou; senão volta ao que era.
async function changePin(newHash) {
    const charId = window.cloudLinkedId;
    const previous = window.currentPinHash;
    const previousUnlock = getUnlockedMap()[charId] || '';
    window.currentPinHash = newHash;
    rememberUnlock(charId, newHash);
    updatePinUI();
    if (await saveToCloud(true)) return true;
    if (window.cloudLinkedId === charId) {
        window.currentPinHash = previous;
        rememberUnlock(charId, previousUnlock);
        updatePinUI();
    }
    showToast('O PIN não foi alterado: não consegui salvar na nuvem.', 'error');
    return false;
}

window.removePin = async function() {
    const ok = await askConfirm('Remover o PIN? Qualquer um vai poder editar esta ficha de novo.');
    if (!ok) return;
    if (await changePin('')) showToast('PIN removido.', 'info');
};

// ================= ABRIR FICHA (lista do grupo) =================
let fichaPickerItems = [];

window.openFichaPicker = async function() {
    const modal = document.getElementById('ficha-picker-modal');
    const list = document.getElementById('ficha-picker-list');
    document.getElementById('ficha-picker-search').value = '';
    list.innerHTML = '<p class="text-sm italic text-zinc-500">Carregando fichas...</p>';
    modal.classList.remove('hidden');
    try {
        const snap = await getDocs(collection(db, 'characters'));
        fichaPickerItems = [];
        snap.forEach(d => {
            if (!isValidCharId(d.id)) return; // IDs antigos com caracteres perigosos ficam de fora
            const c = d.data();
            const active = Array.isArray(c.kits) ? (c.kits.find(k => k.id === c.activeKitId) || c.kits[0]) : null;
            fichaPickerItems.push({
                id: d.id,
                name: c.charName || '',
                player: c.playerName || '',
                level: c.charLevel || '1',
                path: (active && active.path) || c.entityPath || '',
                element: (active && active.element) || c.charElement || 'Físico',
                portrait: c.charPortrait || '',
                locked: !!c.pinHash
            });
        });
        fichaPickerItems.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, 'pt-BR'));
        renderFichaPicker();
        document.getElementById('ficha-picker-search').focus();
    } catch (e) {
        console.error(e);
        list.innerHTML = '<p class="text-sm text-red-400">Não consegui carregar as fichas. Confira a internet e tente de novo.</p>';
    }
};

window.closeFichaPicker = function() {
    document.getElementById('ficha-picker-modal').classList.add('hidden');
};

window.renderFichaPicker = function() {
    const list = document.getElementById('ficha-picker-list');
    const q = document.getElementById('ficha-picker-search').value.trim().toLowerCase();
    const items = fichaPickerItems.filter(f => !q || [f.name, f.player, f.id].some(v => v.toLowerCase().includes(q)));
    if (!items.length) {
        list.innerHTML = `<p class="text-sm italic text-zinc-500">${fichaPickerItems.length ? 'Nenhuma ficha com esse nome.' : 'Ainda não há fichas salvas na nuvem.'}</p>`;
        return;
    }
    list.innerHTML = items.map(f => `
        <button type="button" class="ficha-pick" data-id="${escapeHtml(f.id)}" onclick="pickFicha(this.dataset.id)">
            <span class="ficha-pick-thumb">${isImageSource(f.portrait) ? `<img ${imgSrcAttr(f.portrait)} alt="">` : icon(f.element, 24)}</span>
            <span class="min-w-0 flex-1 text-left">
                <span class="monster-title block text-2xl text-white truncate">${f.locked ? '🔒 ' : ''}${escapeHtml(f.name || 'Sem nome')}</span>
                <span class="block text-xs italic text-zinc-400 truncate">${f.player ? 'de ' + escapeHtml(f.player) + ' · ' : ''}Nv ${escapeHtml(String(f.level))}${f.path ? ` · <span ${pathColorAttr(f.path)}>${escapeHtml(f.path)}</span>` : ''}</span>
                <span class="block text-[11px] text-zinc-600 truncate">ID: ${escapeHtml(f.id)}</span>
            </span>
        </button>
    `).join('');
};

window.pickFicha = async function(id) {
    closeFichaPicker();
    await fetchAndLoadCharacterById(id, 'player');
};

window.startNewFicha = async function() {
    closeFichaPicker();
    await resetData(); // pede confirmação; limpa também o ID, o PIN e a ligação à nuvem
    document.getElementById('char-id').focus();
};
