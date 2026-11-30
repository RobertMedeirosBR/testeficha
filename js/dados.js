'use strict';
// Rolagens de dados e janela de resultado (crítico / falha).
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= DICE ROLLING =================
function executeAttributePoolRoll(attrVal) {
    const count = parseAttrValue(attrVal);
    let rolls = [];
    let chosen = 0;
    let isZeroAttr = false;

    if (count === 0) {
        isZeroAttr = true;
        const r1 = Math.floor(Math.random() * 20) + 1;
        const r2 = Math.floor(Math.random() * 20) + 1;
        rolls = [r1, r2];
        chosen = Math.min(r1, r2);
    } else {
        for (let i = 0; i < count; i++) {
            const r = Math.floor(Math.random() * 20) + 1;
            rolls.push(r);
            if (r > chosen) chosen = r;
        }
    }

    const isCrit = chosen === 20;
    const isFumble = chosen === 1;

    return {
        chosen,
        rolls,
        isZeroAttr,
        isCrit,
        isFumble,
        poolLabel: isZeroAttr ? "2d20 - Pior" : `${count}d20`
    };
}

// Número grande + selo de crítico/falha no estilo editorial.
function buildDiceNumberHtml(value, isCrit, isFumble) {
    const colorClass = isCrit ? 'text-accent' : (isFumble ? 'text-red-700' : 'text-white');
    const tag = isCrit ? 'CRÍTICO' : (isFumble ? 'FALHA' : '');
    return `
        <p class="dice-number ${colorClass}">${value}</p>
        <p class="dice-tag ${colorClass}">${tag}</p>
    `;
}

function applyDiceModalAnimation(isCrit, isFumble) {
    const box = document.getElementById('dice-modal-box');
    if (!box) return;
    box.classList.remove('modal-crit-glow', 'modal-fumble-shake', 'dice-modal-animate');
    void box.offsetWidth;
    box.classList.add('dice-modal-animate');
    if (isCrit) box.classList.add('modal-crit-glow');
    if (isFumble) box.classList.add('modal-fumble-shake');
}

function buildCriticalBannerHtml(isCrit, isFumble) {
    if (isCrit) {
        const elName = document.getElementById('char-element').value || "Físico";
        const elObj = window.elementsData[elName] || window.elementsData["Físico"];
        return `
            <div class="p-3 mt-4 border-t border-accent text-left space-y-1">
                <p class="text-sm text-accent uppercase flex items-center justify-center gap-2">${icon(elName, 18)} ${escapeHtml(elName)} · ${escapeHtml(elObj.effectName)}</p>
                <p class="text-sm text-zinc-300 italic text-center">${escapeHtml(elObj.desc)}</p>
            </div>
        `;
    }
    return '';
}

window.rollAttributeDice = function(attrLabel, rawAttrValue) {
    const res = executeAttributePoolRoll(rawAttrValue);
    const charName = document.getElementById('char-name').value.trim() || 'Personagem';

    const content = `
        <p class="text-sm text-zinc-500 italic">${escapeHtml(charName)}</p>
        <p class="text-base text-zinc-300 uppercase">${escapeHtml(attrLabel)}</p>
        ${buildDiceNumberHtml(res.chosen, res.isCrit, res.isFumble)}
        <p class="text-sm text-zinc-500 italic">${res.poolLabel} → ${res.isZeroAttr ? 'pior' : 'maior'}: ${res.chosen} [${res.rolls.join(', ')}]</p>
        ${buildCriticalBannerHtml(res.isCrit, res.isFumble)}
    `;
    document.getElementById('dice-result-content').innerHTML = content;
    document.getElementById('dice-modal').classList.remove('hidden');
    applyDiceModalAnimation(res.isCrit, res.isFumble);

    logPlayerRoll({
        charName,
        type: res.isCrit ? "🔥 CRÍTICO" : "Atributo",
        title: attrLabel,
        total: res.chosen,
        details: `${res.poolLabel} ➔ ${res.isZeroAttr ? 'Pior' : 'Maior'}: ${res.chosen} [${res.rolls.join(', ')}]`
    });
};

window.rollSkillDice = function(skillName, attrKey, skillInputId) {
    const rawAttrVal = document.getElementById(`attr-${attrKey}`).value;
    const skillBonus = parseInt(document.getElementById(skillInputId).value, 10) || 0;

    const res = executeAttributePoolRoll(rawAttrVal);
    const finalResult = res.chosen + skillBonus;
    const charName = document.getElementById('char-name').value.trim() || 'Personagem';
    const attrLabel = window.attrLabels[attrKey] || attrKey;
    const pickType = res.isZeroAttr ? "Pior Dado" : "Maior Dado";

    const content = `
        <p class="text-sm text-zinc-500 italic">${escapeHtml(charName)}</p>
        <p class="text-base text-zinc-300 uppercase">${escapeHtml(attrLabel)} · ${escapeHtml(skillName)}</p>
        ${buildDiceNumberHtml(finalResult, res.isCrit, res.isFumble)}
        <p class="text-sm text-zinc-400">${pickType.toLowerCase()} (${res.poolLabel}): ${res.chosen} + perícia ${skillBonus}</p>
        <p class="text-sm text-zinc-500 italic">[${res.rolls.join(', ')}]</p>
        ${buildCriticalBannerHtml(res.isCrit, res.isFumble)}
    `;
    document.getElementById('dice-result-content').innerHTML = content;
    document.getElementById('dice-modal').classList.remove('hidden');
    applyDiceModalAnimation(res.isCrit, res.isFumble);

    logPlayerRoll({
        charName,
        type: res.isCrit ? "🔥 CRÍTICO" : "Perícia",
        title: skillName,
        total: finalResult,
        details: `${res.poolLabel} (${res.chosen}) + ${skillBonus} = ${finalResult} [${res.rolls.join(', ')}]`
    });
};

window.closeDiceModal = function() {
    document.getElementById('dice-modal').classList.add('hidden');
};
