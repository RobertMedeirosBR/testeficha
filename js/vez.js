'use strict';
// De quem é a vez: a faixa no topo da Ficha e do Kit.
// A luta completa (config/combat_state: PV, fraquezas...) só o Mestre lê. Para os jogadores ele
// publica à parte, em config/settings (campo combatTurn), só a rodada e os nomes da fila.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

const TURN_EXPIRES_MS = 12 * 60 * 60 * 1000; // luta esquecida aberta some da ficha depois disso
const HIDDEN_NAME = '???';

let combatTurn = null;      // o que veio da nuvem: { round, queue: [{ name, id? }], updatedAt } ou null
let cloudCombatTurn;        // último valor recebido ou enviado (undefined = ainda não sei)

// ================= MESTRE: PUBLICAR =================
// A luta começa no primeiro clique em "Começar Luta". Filas de antes dessa versão não têm "started".
function isCombatStarted(st) {
    return st.started !== undefined ? st.started : (st.round || 1) > 1 || st.turnIndex > 0;
}

// Fila a partir de quem está jogando. Quem o Mestre ocultou não aparece; na vez dele, vira "???".
function publicTurnOf(st) {
    if (!isCombatStarted(st) || !st.list.length) return null;
    const ordered = [...st.list.slice(st.turnIndex), ...st.list.slice(0, st.turnIndex)];
    const queue = ordered
        .filter((item, i) => i === 0 || !item.hidden)
        .map(item => item.hidden ? { name: HIDDEN_NAME } : item.charId ? { name: item.name, id: item.charId } : { name: item.name });
    return { round: st.round || 1, queue };
}

// Só grava quando a vez ou a fila mudou: mexer no PV de um inimigo não avisa todo mundo.
async function publishCombatTurn() {
    const next = publicTurnOf(window.initiativeState);
    const { updatedAt, ...current } = cloudCombatTurn || {};
    if (cloudCombatTurn !== undefined && deepEqual(next, cloudCombatTurn && current)) return;
    cloudCombatTurn = next && { ...next, updatedAt: Date.now() };
    try {
        await setDoc(doc(db, 'config', 'settings'), { combatTurn: cloudCombatTurn }, { merge: true });
    } catch (e) {
        cloudCombatTurn = undefined; // não sei o que ficou na nuvem: a próxima tentativa envia de novo
        throw e;
    }
}

// ================= JOGADOR: MOSTRAR =================
// Chamado quando a nuvem manda config/settings (ver loadGlobalSettings em nuvem.js).
function receiveCombatTurn(turn) {
    combatTurn = cloudCombatTurn = turn && Array.isArray(turn.queue) && turn.queue.length ? turn : null;
    renderTurnStrip();
}

function isMyTurnEntry(entry) {
    const clean = (name) => String(name || '').trim().toLowerCase();
    const myName = clean(document.getElementById('char-name').value);
    return (!!entry.id && entry.id === window.cloudLinkedId) || (!!myName && clean(entry.name) === myName);
}

function renderTurnStrip() {
    const strip = document.getElementById('turn-strip');
    const active = !!combatTurn && Date.now() - combatTurn.updatedAt < TURN_EXPIRES_MS;
    strip.hidden = !active;
    if (!active) return;

    const [now, ...next] = combatTurn.queue;
    const label = (entry) => isMyTurnEntry(entry) ? 'você' : entry.name;
    const mine = isMyTurnEntry(now);
    strip.classList.toggle('is-mine', mine);
    document.getElementById('turn-now').textContent = mine ? 'É a sua vez!' : `Vez de ${now.name}`;
    document.getElementById('turn-next').textContent = next.length ? `Depois: ${next.slice(0, 2).map(label).join(', ')}` : '';
    document.getElementById('turn-round').textContent = `Rodada ${combatTurn.round}`;
    document.getElementById('turn-queue').innerHTML = combatTurn.queue
        .map((entry, i) => `<li class="${i === 0 ? 'is-now' : ''}">${escapeHtml(label(entry))}</li>`).join('');
}
