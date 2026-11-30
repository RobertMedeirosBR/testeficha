'use strict';
// Janelas de consulta: Guia dos Caminhos e Guia de Elementos.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= MODALS: GUIDES =================
window.togglePathGuideModal = function() {
    const modal = document.getElementById('path-guide-modal');
    if (modal.classList.contains('hidden')) {
        const content = document.getElementById('path-guide-content');
        let html = '';
        for (const [pName, pData] of Object.entries(window.entityPathsData)) {
            html += `
                <div class="border border-zinc-800 p-4 rounded bg-black space-y-2">
                    <div class="flex flex-wrap justify-between items-center gap-2 border-b border-zinc-900 pb-2">
                        <h4 class="text-xl font-bold text-white uppercase">${escapeHtml(pName)}</h4>
                        <span class="text-xs text-zinc-400">PV Base: ${pData.pvBase} (+${pData.pvGain}/Nível) | PP Base: ${pData.ppBase} (+${pData.ppGain}/Nível)</span>
                    </div>
                    <p class="italic text-zinc-300 text-base leading-relaxed">“${escapeHtml(pData.quote)}”</p>
                    <p class="text-sm text-white pt-1"><strong>Função Principal:</strong> <span class="text-zinc-300">${escapeHtml(pData.role)}</span></p>
                    <ul class="space-y-2 text-sm text-zinc-400 leading-relaxed">
                        ${pData.mechanics.map(m => {
                            const cut = m.indexOf(':');
                            const title = cut > 0 ? m.slice(0, cut) : '';
                            const text = cut > 0 ? m.slice(cut + 1).trim() : m;
                            return `<li class="pl-4 border-l border-zinc-800">${title ? `<strong class="text-zinc-100">${escapeHtml(title)}:</strong> ` : ''}${escapeHtml(text)}</li>`;
                        }).join('')}
                    </ul>
                </div>
            `;
        }
        content.innerHTML = html;
        modal.classList.remove('hidden');
    } else {
        modal.classList.add('hidden');
    }
};

window.toggleElementsGuideModal = function() {
    const modal = document.getElementById('elements-guide-modal');
    if (modal.classList.contains('hidden')) {
        const content = document.getElementById('elements-guide-content');
        let html = '';
        for (const [elName, elData] of Object.entries(window.elementsData)) {
            html += `
                <div class="border border-zinc-800 p-4 rounded bg-black space-y-2">
                    <div class="flex justify-between items-center border-b border-zinc-900 pb-2">
                        <h4 class="text-lg font-bold text-white uppercase flex items-center gap-2">${icon(elName, 22)}${escapeHtml(elName)}</h4>
                        <span class="text-xs px-2 py-0.5 bg-zinc-900 border border-zinc-700 rounded text-zinc-200 font-bold">Efeito: ${escapeHtml(elData.effectName)}</span>
                    </div>
                    <p class="text-xs text-zinc-300 leading-relaxed">${escapeHtml(elData.desc)}</p>
                </div>
            `;
        }
        content.innerHTML = html;
        modal.classList.remove('hidden');
    } else {
        modal.classList.add('hidden');
    }
};
