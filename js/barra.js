'use strict';
// Barra fixa no rodapé do celular: PV, PP, Escudo e um teclado de números para dano, cura e PP.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).
// O teclado é do próprio site porque o do celular cobre tudo o que fica preso no rodapé.

const VITALS_BAR_MAX_DIGITS = 5;
let vitalsBarAmount = '';
let vitalsBarMessageTimer = null;

// Copia os números da ficha para a barra (chamada por updateVitalProgressBars).
function updateVitalsBar(vitals) {
    const text = (id, value) => { document.getElementById(id).textContent = value; };
    text('bar-pv', vitals.curPv);
    text('bar-pv-max', `/${vitals.maxPv}`);
    text('bar-pp', vitals.curPp);
    text('bar-pp-max', `/${vitals.maxPp}`);
    text('bar-shield', parseInt(document.getElementById('current-shield').value, 10) || 0);
    document.getElementById('bar-pv-fill').style.width = `${vitals.pvPct}%`;
    document.getElementById('bar-pp-fill').style.width = `${vitals.ppPct}%`;
    document.getElementById('vitals-bar').classList.toggle('is-low', vitals.isLow);
}

function showVitalsBarMessage(message, isError = false) {
    const el = document.getElementById('vitals-bar-message');
    clearTimeout(vitalsBarMessageTimer);
    el.textContent = message;
    el.classList.toggle('is-error', isError);
    if (message) vitalsBarMessageTimer = setTimeout(() => { el.textContent = ''; }, 5000);
}

function setVitalsBarAmount(digits) {
    vitalsBarAmount = digits;
    const el = document.getElementById('vitals-pad-amount');
    el.textContent = digits || '0';
    el.classList.toggle('is-empty', !digits);
}

window.toggleVitalsPad = function(open = document.getElementById('vitals-pad').hidden) {
    document.getElementById('vitals-pad').hidden = !open;
    document.getElementById('vitals-bar-toggle').setAttribute('aria-expanded', String(open));
    document.getElementById('vitals-bar-action').textContent = open ? 'Fechar' : 'Dano / Cura';
    setVitalsBarAmount('');
    if (open) showVitalsBarMessage('');
};

window.pressVitalsPad = function(key) {
    if (key === 'apagar') return setVitalsBarAmount(vitalsBarAmount.slice(0, -1));
    if (key === 'limpar') return setVitalsBarAmount('');
    if (vitalsBarAmount.length >= VITALS_BAR_MAX_DIGITS) return;
    setVitalsBarAmount((vitalsBarAmount + key).replace(/^0+/, ''));
};

// Deu certo: fecha o teclado e mostra o resultado. Não deu: fica aberto e explica.
window.applyVitalsPad = function(action) {
    const { ok, message } = changeVitals(action, vitalsBarAmount);
    if (ok) toggleVitalsPad(false);
    showVitalsBarMessage(message, !ok);
};

// A barra aparece na Ficha e no Kit; o painel do Mestre não usa.
function setVitalsBarVisible(visible) {
    document.body.classList.toggle('has-vitals-bar', visible);
    if (!visible) { toggleVitalsPad(false); showVitalsBarMessage(''); }
}

// Os avisos do rodapé ficam sempre logo acima da barra, aberta ou fechada.
new ResizeObserver(() => {
    const height = document.getElementById('vitals-bar').offsetHeight;
    document.body.style.setProperty('--vitals-bar-height', `${height}px`);
}).observe(document.getElementById('vitals-bar'));
