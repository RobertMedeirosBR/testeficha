'use strict';
// Estado global, janela de confirmação e notificações (toasts).
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

window.currentGlobalMaxAttr = 5;
window.currentGlobalMaxSkill = 20;
window.importedPlayers = [];
window.activeStatusEffects = [];
// Biblioteca de kits: preenchida por resetKitLibrary() / loadKitLibraryFromData().
window.characterKits = [];
window.activeKitId = null;
window.kitLibraryUnlocked = false;
window.characterKit = { title: "", customQuote: "", bannerUrl: "", passives: [], skills: [] };
window.isEditingKit = false;

// Master Combat State
window.initiativeState = { round: 1, turnIndex: 0, list: [] };
window.masterNpcs = [];

const allElementsList = ["Físico", "Fogo", "Água", "Terra", "Vento", "Raio", "Gelo", "Luz", "Vazio"];

let rollsUnsubscribe = null;
let charRealtimeUnsubscribe = null;
let masterPlayersUnsubscribe = null;
let combatStateUnsubscribe = null;
let cloudAutoSaveTimer = null;
let confirmResolver = null;

// ================= CUSTOM CONFIRM MODAL =================
window.askConfirm = function(message) {
    return new Promise((resolve) => {
        confirmResolver = resolve;
        document.getElementById('confirm-modal-message').innerText = message;
        document.getElementById('confirm-modal').classList.remove('hidden');
    });
};

window.closeConfirmModal = function(result) {
    document.getElementById('confirm-modal').classList.add('hidden');
    if (confirmResolver) {
        confirmResolver(result);
        confirmResolver = null;
    }
};

// ================= TOAST NOTIFICATION SYSTEM =================
window.showToast = function(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
        success: 'border-green-600 bg-zinc-950 text-green-300',
        error: 'border-red-600 bg-zinc-950 text-red-300',
        info: 'border-zinc-500 bg-zinc-950 text-white'
    };

    const toast = document.createElement('div');
    toast.className = `toast-animate pointer-events-auto border-l-4 px-4 py-3 rounded shadow-lg text-xs md:text-sm flex justify-between items-center gap-3 ${colors[type] || colors.info}`;
    toast.innerHTML = `
        <span>${escapeHtml(message)}</span>
        <button type="button" class="text-zinc-500 hover:text-white font-bold" onclick="this.parentElement.remove()">✕</button>
    `;
    container.appendChild(toast);

    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, 3500);
};
