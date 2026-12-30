'use strict';
// Painel do Mestre compacto: cada jogador e cada inimigo é uma linha (nome, PV, PP, Escudo) que
// abre ao tocar. Quem faltou na sessão sai da lista e fica nos "Ausentes".
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

const openMasterCards = new Set();  // 'p:<id da ficha>' e 'n:<id do inimigo>' que estão abertos
window.absentPlayers = [];          // ids das fichas ausentes (salvo em config/combat_state)

// Linha clicável. vitals: [{ label, cur, max?, fill? }]; tags: efeitos ativos.
function masterRowHtml({ key, name, detail = '', imageHtml = '', tags = [], alert = '', vitals }) {
    const open = openMasterCards.has(key);
    const icons = tags.map(t => `<span title="${escapeHtml(t)}">${statusIcon(t, 15) || '•'}</span>`).join('');
    const boxes = vitals.map(v => {
        const pct = v.max ? Math.max(0, Math.min(100, Math.round(toInt(v.cur) / v.max * 100))) : 0;
        return `
            <span class="bar-vital ${v.fill === 'red' && pct <= 20 ? 'is-low' : ''}">
                <span class="bar-label">${v.label}</span>
                <span><b>${escapeHtml(String(v.cur))}</b>${v.max !== undefined ? `<small>/${v.max}</small>` : ''}</span>
                <span class="vital-bar-bg">${v.fill ? `<span class="vital-bar-fill ${v.fill === 'red' ? 'bg-red-600' : 'bg-blue-500'}" style="width:${pct}%"></span>` : ''}</span>
            </span>`;
    }).join('');
    return `
        <button type="button" class="master-row" aria-expanded="${open}" data-focus="${key}" onclick="toggleMasterCard('${key}')">
            ${imageHtml}
            <span class="master-row-who">
                <span class="master-row-name">${escapeHtml(name)}</span>
                <span class="master-row-detail">${alert ? `<strong>${alert}</strong>` : ''}<span>${escapeHtml(detail)}</span>${icons ? `<span class="master-row-tags">${icons}</span>` : ''}</span>
            </span>
            <span class="master-row-vitals">${boxes}</span>
            <span class="master-row-arrow" aria-hidden="true">${open ? '▾' : '▸'}</span>
        </button>`;
}

window.toggleMasterCard = function(key) {
    if (openMasterCards.has(key)) openMasterCards.delete(key); else openMasterCards.add(key);
    const isPlayer = key.startsWith('p:');
    keepFocus(document.getElementById(isPlayer ? 'master-players-list' : 'master-npcs-list'),
        isPlayer ? renderMasterPlayersList : renderMasterNpcsList);
};

// ================= AUSENTES =================
const isAbsent = (charId) => window.absentPlayers.includes(charId);

window.setPlayerAbsent = function(charId, absent) {
    if (!requireMaster()) return;
    window.absentPlayers = window.absentPlayers.filter(id => id !== charId);
    if (absent) window.absentPlayers.push(charId);
    openMasterCards.delete(`p:${charId}`);
    // Quem faltou também sai da fila da luta (se era a vez dele, passa para o próximo).
    const inQueue = absent ? window.initiativeState.list.findIndex(item => item.charId === charId) : -1;
    if (inQueue >= 0) {
        showToast(`${window.initiativeState.list[inQueue].name} saiu da fila da luta.`, 'info');
        takeFromInitiative(inQueue);
        renderInitiativeList();
    }
    renderMasterPlayersList();
    saveMasterCombatState();
};

// Personagens com o mesmo nome só se distinguem pelo ID.
function hasSameName(name, names) {
    const clean = (n) => String(n || '').trim().toLowerCase();
    return names.filter(n => clean(n) === clean(name)).length > 1;
}

function renderAbsentPlayers() {
    const absent = window.importedPlayers.filter(p => isValidCharId(p.firestoreId) && isAbsent(p.firestoreId));
    document.getElementById('master-absent-players').innerHTML = absent.length ? `
        <span class="text-sm text-zinc-400">Ausentes (toque para voltar):</span>
        ${absent.map(p => `<button type="button" onclick="setPlayerAbsent('${p.firestoreId}', false)" class="px-2.5 py-1 text-sm border border-zinc-700 hover:border-white rounded">${escapeHtml(p.charName || 'Sem Nome')} <span class="text-zinc-400">(${escapeHtml(p.firestoreId)})</span></button>`).join('')}
    ` : '';
}
