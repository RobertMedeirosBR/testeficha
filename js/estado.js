'use strict';
// Estado global, janela de confirmação e notificações (toasts).
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// Até os limites do Mestre chegarem da nuvem não limita nada: senão rebaixaria a ficha ao abrir.
window.currentGlobalMaxAttr = 999;
window.currentGlobalMaxSkill = 999;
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

// ================= AVISO FIXO DE "NÃO SALVO" =================
// Fica no rodapé enquanto algo não estiver salvo (ficha, combate do Mestre...). Não bloqueia cliques.
const saveAlerts = new Map();
function setSaveAlert(key, text) {
    if ((saveAlerts.get(key) || '') === text) return;
    if (text) saveAlerts.set(key, text); else saveAlerts.delete(key);
    const el = document.getElementById('save-alert');
    el.innerHTML = [...saveAlerts.values()].map(t => `<span>${escapeHtml(t)}</span>`).join('');
    document.body.classList.toggle('has-save-alert', saveAlerts.size > 0);
}

// ================= REDESENHAR SEM PERDER O CURSOR =================
// Uma mudança que chega de outro aparelho redesenha a lista; quem está escrevendo nela continua no
// mesmo campo (data-focus) e na mesma letra.
function keepFocus(root, render) {
    const el = document.activeElement;
    const key = el && root.contains(el) ? el.dataset.focus : '';
    const { selectionStart: start, selectionEnd: end } = el || {};
    render();
    if (!key) return;
    const next = [...root.querySelectorAll('[data-focus]')].find(x => x.dataset.focus === key);
    if (!next || next === document.activeElement) return;
    next.focus({ preventScroll: true });
    if (typeof start === 'number') next.setSelectionRange(start, end);
}

// ================= ITENS COM ID =================
// Itens e habilidades de fichas antigas não têm id. O id vem da posição, para todos os aparelhos
// chegarem ao mesmo.
function withItemIds(list, prefix) {
    const used = new Set();
    const given = new Set(list.map(x => x.id).filter(Boolean));
    return list.map((x, i) => {
        let id = x.id && !used.has(x.id) ? x.id : `${prefix}-${i}`;
        while (used.has(id) || (id !== x.id && given.has(id))) id += 'b';
        used.add(id);
        return { ...x, id };
    });
}

// ================= IMAGENS ENVIADAS DO APARELHO =================
// Cada imagem enviada é reduzida, comprimida e guardada num documento próprio da
// coleção "images" do Firestore (1 imagem = 1 documento, até ~1 MB cada).
// A ficha guarda só a referência "img:<id>", por isso um kit pode ter dezenas de imagens.
// Também são aceitos links (http/https) e, por compatibilidade, imagens antigas
// guardadas direto na ficha (data:image/...).
const IMAGE_DATA_URL_PATTERN = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const IMAGE_REF_PATTERN = /^img:[A-Za-z0-9]{20}$/;
const BLANK_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function isImageSource(value) {
    return typeof value === 'string' && (
        /^https?:\/\/\S+$/i.test(value) || IMAGE_DATA_URL_PATTERN.test(value) || IMAGE_REF_PATTERN.test(value)
    );
}

// Imagem enviada pelo site (guardada no Firestore ou, nas fichas antigas, dentro da ficha).
function isUploadedImage(value) {
    return typeof value === 'string' && (IMAGE_REF_PATTERN.test(value) || value.startsWith('data:'));
}

// id -> Promise<data URL>. Cada imagem é lida do Firestore uma vez por visita.
const imageCache = new Map();

function resolveImageSource(value) {
    if (!IMAGE_REF_PATTERN.test(value)) return Promise.resolve(value);
    const id = value.slice(4);
    if (!imageCache.has(id)) {
        const request = getDoc(doc(db, 'images', id)).then(snap => {
            if (!snap.exists()) throw new Error('missing-image');
            return snap.data().data;
        });
        request.catch(() => imageCache.delete(id)); // permite tentar de novo depois
        imageCache.set(id, request);
    }
    return imageCache.get(id);
}

// Atributos de <img> para usar nos templates: links e imagens antigas vão direto no src;
// referências "img:" ficam com um pixel vazio até a imagem chegar (ver hydrateImages).
function imgSrcAttr(value) {
    if (IMAGE_REF_PATTERN.test(value)) return `src="${BLANK_PIXEL}" data-img-ref="${value}"`;
    return `src="${escapeHtml(value)}"`;
}

function hydrateImages(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('img[data-img-ref]').forEach(img => {
        const ref = img.getAttribute('data-img-ref');
        img.removeAttribute('data-img-ref');
        resolveImageSource(ref)
            .then(src => { img.src = src; })
            .catch(() => { img.alt = 'imagem não encontrada'; img.classList.add('img-missing'); });
    });
}

// Qualquer <img data-img-ref> que apareça na página (vitrine, editor, painel do Mestre)
// é carregado sozinho, sem cada parte do site ter de se lembrar disso.
new MutationObserver(mutations => {
    for (const m of mutations) {
        for (const node of m.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.matches('img[data-img-ref]')) hydrateImages(node.parentNode);
            else if (node.querySelector('img[data-img-ref]')) hydrateImages(node);
        }
    }
}).observe(document.documentElement, { childList: true, subtree: true });

function randomImageId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    return Array.from(bytes, b => chars[b % chars.length]).join('');
}

// Comprime e envia a imagem para o Firestore. Devolve { ref: "img:<id>", bytes }.
async function uploadImageFile(file, limits) {
    const dataUrl = await compressImageFile(file, limits);
    const id = randomImageId();
    try {
        await setDoc(doc(db, 'images', id), { data: dataUrl, createdAt: Date.now() });
    } catch (e) {
        console.error(e);
        throw new Error(e && e.code === 'permission-denied' ? 'not-allowed' : 'upload-failed');
    }
    imageCache.set(id, Promise.resolve(dataUrl));
    return { ref: 'img:' + id, bytes: Math.round(dataUrl.length * 0.75) };
}

// Mensagem amigável para os erros de envio de imagem.
function imageUploadErrorMessage(e) {
    switch (e && e.message) {
        case 'not-an-image': return 'Esse arquivo não é uma imagem.';
        case 'not-allowed': return 'O Firebase recusou a imagem: falta publicar a regra de imagens no Firestore.';
        case 'upload-failed': return 'Não consegui enviar a imagem. Confira a internet e tente de novo.';
        default: return 'Não consegui ler essa imagem. Tente uma foto em JPG ou PNG.';
    }
}

// O Firestore aceita até 1 MiB por documento (ficha); deixamos uma folga.
// Com as imagens em documentos próprios isto só pesa em fichas antigas com imagens embutidas.
const FICHA_MAX_BYTES = 950 * 1024;

function getFichaSizeBytes(data) {
    return new Blob([JSON.stringify(data)]).size;
}

// Reduz a imagem para caber em maxWidth x maxHeight e comprime até ficar abaixo de maxBytes.
// Devolve um data URL (WebP, ou JPEG nos navegadores sem WebP).
async function compressImageFile(file, { maxWidth = 600, maxHeight = 800, maxBytes = 150 * 1024 } = {}) {
    if (!file || !/^image\//.test(file.type)) throw new Error('not-an-image');
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('unreadable'); });
    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    for (let attempt = 0; attempt < 6; attempt++) {
        canvas.width = width;
        canvas.height = height;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height); // fundo preto para PNG transparente
        ctx.drawImage(bitmap, 0, 0, width, height);
        for (const quality of [0.85, 0.72, 0.6]) {
            let dataUrl = canvas.toDataURL('image/webp', quality);
            if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', quality);
            // tamanho real em bytes ≈ 3/4 do texto base64
            if (dataUrl.length * 0.75 <= maxBytes) {
                bitmap.close();
                return dataUrl;
            }
        }
        width = Math.round(width * 0.8);
        height = Math.round(height * 0.8);
    }
    bitmap.close();
    throw new Error('too-big');
}
