'use strict';
// Início da página.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// Inicia o login e prepara a página depois de todos os arquivos carregarem.
startAuthListener();

// ================= INITIALIZATION =================
window.addEventListener('DOMContentLoaded', async () => {
    resetKitLibrary();
    applyActiveKitToSheet();
    renderKitLibrary();
    renderSkillsInputs();
    calculateVitals();
    updateElementInfoUI();
    renderStatusEffects();
    renderRollHistory();
    renderInventory();
    validateAttributes();
    validateSkills();
    updateVitalProgressBars();
    renderKitShowroom();
    // Espera saber se é o Mestre (mostra a biblioteca de kits e o painel ao vivo).
    await authReady;
    loadGlobalSettings();
    updatePinUI();
    restoreLocalDraft(); // continua sozinho: junta o rascunho com a ficha da nuvem
    renderKitLibrary();
    if (isMasterSession) masterLoadAllCloud(true);
});
