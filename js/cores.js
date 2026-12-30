'use strict';
// Cores dos Caminhos. Cada Caminho tem:
//  - color: a cor principal, usada no Kit de Habilidades e no nome do Caminho (lista de fichas).
//    A Ficha não usa: nela, o nome e os títulos são brancos;
//  - rgb + rgbColors: o efeito "RGB animado", que passa pelas cores escolhidas pelo Mestre.
//    O efeito só aparece no Kit de Habilidades (título do kit e nome do Caminho).
// O Mestre edita no painel; fica salvo em config/settings (campo pathColors) e vale para todos.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

const RAINBOW = ['#FF4D6D', '#FFA94D', '#F5E94D', '#4DFF9A', '#4DC3FF', '#B04DFF'];

const DEFAULT_PATH_COLORS = {
    "A Guerra": { color: "#9E1B1B", rgb: false, rgbColors: ["#9E1B1B", "#E8533A"] },
    "A Fome": { color: "#C8102E", rgb: false, rgbColors: ["#C8102E", "#5A0010"] },
    "A Evolução": { color: "#1FB8FF", rgb: false, rgbColors: ["#1FB8FF", "#7DF9FF", "#2B59FF"] },
    "A Preservação": { color: "#8B5A2B", rgb: false, rgbColors: ["#8B5A2B", "#C08A4E"] },
    "A Cura": { color: "#2FBF5B", rgb: false, rgbColors: ["#2FBF5B", "#8CF5A6"] },
    "A Inteligência": { color: "#2A52BE", rgb: false, rgbColors: ["#2A52BE", "#4AA8FF"] },
    "A Mentira": { color: "#C9CCD1", rgb: false, rgbColors: ["#C9CCD1", "#FFFFFF"] },
    "A Reminiscência": { color: "#9CC3E6", rgb: false, rgbColors: ["#9CC3E6", "#FFFFFF"] },
    "A Ordem": { color: "#E8B931", rgb: false, rgbColors: ["#E8B931", "#FFF3B0"] },
    "O Espaço": { color: "#6A2BD9", rgb: false, rgbColors: ["#6A2BD9", "#1E0B4A", "#B45CFF"] },
    "A Diversão": { color: "#FF6EC7", rgb: true, rgbColors: RAINBOW.slice() }
};

const PATH_NAMES = Object.keys(DEFAULT_PATH_COLORS);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const MIN_RGB_COLORS = 2;
const MAX_RGB_COLORS = 6;

// Cores em uso (padrão + o que o Mestre salvou na nuvem).
window.pathColors = JSON.parse(JSON.stringify(DEFAULT_PATH_COLORS));

function normalizePathColor(value, fallback) {
    const v = value && typeof value === 'object' ? value : {};
    let list = Array.isArray(v.rgbColors) ? v.rgbColors.filter(c => HEX_COLOR.test(c)).slice(0, MAX_RGB_COLORS) : [];
    if (list.length < MIN_RGB_COLORS) list = fallback.rgbColors.slice();
    return {
        color: HEX_COLOR.test(v.color) ? v.color : fallback.color,
        rgb: typeof v.rgb === 'boolean' ? v.rgb : fallback.rgb,
        rgbColors: list
    };
}

function getPathStyle(pathName) {
    return window.pathColors[pathName] || { color: '#f4f4f0', rgb: false, rgbColors: [] };
}

// Classe CSS da animação de um Caminho (os nomes têm acento, por isso usamos a posição).
function rgbClassFor(pathName) {
    const i = PATH_NAMES.indexOf(pathName);
    return i >= 0 ? `rgb-path-${i}` : '';
}

// Para templates fora do kit: sempre a cor principal, fixa.
function pathColorAttr(pathName) {
    return `style="color:${getPathStyle(pathName).color}"`;
}

// Para o Kit de Habilidades: com "RGB animado" ligado, anima pelas cores escolhidas.
function pathKitColorAttr(pathName) {
    const s = getPathStyle(pathName);
    return s.rgb && rgbClassFor(pathName) ? `class="${rgbClassFor(pathName)}"` : `style="color:${s.color}"`;
}

// Gera as animações (@keyframes) de cada Caminho com as cores do Mestre.
function buildRgbStyles() {
    let tag = document.getElementById('path-rgb-styles');
    if (!tag) {
        tag = document.createElement('style');
        tag.id = 'path-rgb-styles';
        document.head.appendChild(tag);
    }
    tag.textContent = PATH_NAMES.map((path, i) => {
        const colors = getPathStyle(path).rgbColors;
        if (!colors || colors.length < MIN_RGB_COLORS) return '';
        const loop = colors.concat(colors[0]);
        const frames = loop.map((c, k) => `${Math.round((k / (loop.length - 1)) * 1000) / 10}% { color: ${c}; }`).join(' ');
        // ~2 segundos por cor
        return `@keyframes rgb-path-${i}-kf { ${frames} }\n.rgb-path-${i} { animation: rgb-path-${i}-kf ${colors.length * 2}s ease-in-out infinite; }`;
    }).join('\n');
}

// Chamado quando a nuvem manda config/settings (ver loadGlobalSettings em nuvem.js).
function setPathColorsFromCloud(saved) {
    const merged = {};
    for (const [path, def] of Object.entries(DEFAULT_PATH_COLORS)) {
        merged[path] = normalizePathColor(saved && saved[path], def);
    }
    window.pathColors = merged;
    refreshPathColorViews();
}

// Pinta o Kit de Habilidades com a cor principal do Caminho do kit ativo.
function applyPathColorToPage() {
    const pathName = document.getElementById('entity-path').value || 'A Guerra';
    document.documentElement.style.setProperty('--pc', getPathStyle(pathName).color);
}

function refreshPathColorViews() {
    buildRgbStyles();
    applyPathColorToPage();
    if (typeof renderKitShowroom === 'function') renderKitShowroom();
    if (typeof renderKitLibrary === 'function') renderKitLibrary();
    renderPathColorEditor();
}

// ================= EDITOR DO MESTRE =================
function renderPathColorEditor() {
    const box = document.getElementById('path-colors-editor');
    if (!box) return;
    box.innerHTML = PATH_NAMES.map(path => {
        const s = getPathStyle(path);
        const key = escapeHtml(path);
        const swatches = s.rgbColors.map((c, ci) => `
            <input type="color" value="${c}" aria-label="Cor ${ci + 1} do RGB de ${key}" data-path="${key}" data-i="${ci}" oninput="onRgbColorInput(this.dataset.path, +this.dataset.i, this.value)">
        `).join('');
        return `
            <div class="path-color-row">
                <div class="flex items-center gap-3">
                    <span class="monster-title text-2xl flex-1 min-w-0 truncate ${s.rgb ? rgbClassFor(path) : ''}" ${s.rgb ? '' : `style="color:${s.color}"`}>${key}</span>
                    <label class="flex items-center gap-1.5 text-xs text-zinc-400" title="Cor no Kit de Habilidades">
                        cor <input type="color" value="${s.color}" aria-label="Cor principal de ${key}" data-path="${key}" oninput="onPathColorInput(this.dataset.path, this.value)">
                    </label>
                    <label class="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer select-none" title="Animação no Kit de Habilidades">
                        <input type="checkbox" data-path="${key}" ${s.rgb ? 'checked' : ''} onchange="onPathRgbToggle(this.dataset.path, this.checked)"> RGB
                    </label>
                    <button type="button" data-path="${key}" onclick="resetPathColor(this.dataset.path)" class="text-[11px] text-zinc-500 hover:text-white underline">padrão</button>
                </div>
                ${s.rgb ? `
                    <div class="flex flex-wrap items-center gap-2 pt-2">
                        <span class="text-xs italic text-zinc-500">cores do RGB (no kit):</span>
                        ${swatches}
                        ${s.rgbColors.length < MAX_RGB_COLORS ? `<button type="button" data-path="${key}" onclick="addRgbColor(this.dataset.path)" class="pin-btn" aria-label="Adicionar cor ao RGB">+</button>` : ''}
                        ${s.rgbColors.length > MIN_RGB_COLORS ? `<button type="button" data-path="${key}" onclick="removeRgbColor(this.dataset.path)" class="pin-btn" aria-label="Tirar a última cor do RGB">−</button>` : ''}
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

// Muda na hora (pré-visualização); só vai para todos ao clicar em "Salvar cores".
window.onPathColorInput = function(path, value) {
    const s = window.pathColors[path];
    if (!s || !HEX_COLOR.test(value)) return;
    s.color = value;
    const name = document.querySelector(`#path-colors-editor input[aria-label="Cor principal de ${CSS.escape(path)}"]`);
    const label = name && name.closest('.path-color-row').querySelector('.monster-title');
    if (label && !s.rgb) label.style.color = value;
    applyPathColorToPage();
    if (typeof renderKitShowroom === 'function') renderKitShowroom();
};

// Sem redesenhar o editor, para o seletor de cor não fechar enquanto se escolhe.
window.onRgbColorInput = function(path, index, value) {
    const s = window.pathColors[path];
    if (!s || !HEX_COLOR.test(value) || !s.rgbColors[index]) return;
    s.rgbColors[index] = value;
    buildRgbStyles();
};

window.addRgbColor = function(path) {
    const s = window.pathColors[path];
    if (!s || s.rgbColors.length >= MAX_RGB_COLORS) return;
    s.rgbColors.push('#FFFFFF');
    refreshPathColorViews();
};

window.removeRgbColor = function(path) {
    const s = window.pathColors[path];
    if (!s || s.rgbColors.length <= MIN_RGB_COLORS) return;
    s.rgbColors.pop();
    refreshPathColorViews();
};

window.onPathRgbToggle = function(path, checked) {
    if (!window.pathColors[path]) return;
    window.pathColors[path].rgb = !!checked;
    refreshPathColorViews();
};

window.resetPathColor = function(path) {
    if (!DEFAULT_PATH_COLORS[path]) return;
    window.pathColors[path] = JSON.parse(JSON.stringify(DEFAULT_PATH_COLORS[path]));
    refreshPathColorViews();
};

window.savePathColors = async function() {
    if (!requireMaster()) return;
    try {
        await setDoc(doc(db, 'config', 'settings'), { pathColors: window.pathColors }, { merge: true });
        showToast('Cores dos Caminhos salvas para todos!', 'success');
    } catch (e) {
        console.error(e);
        showToast('Erro ao salvar as cores.', 'error');
    }
};

buildRgbStyles();
