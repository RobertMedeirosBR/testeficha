'use strict';
// Kit de Habilidades: biblioteca de formas, editor e vitrine do kit.
// Faz parte do site do Jornada RPG: todos os arquivos em js/ compartilham as mesmas
// variáveis e funções globais (carregados em ordem pelo index.html).

// ================= KIT DE HABILIDADES FUNCTIONS =================
// ================= BIBLIOTECA DE KITS (FORMAS) =================
// Cada ficha guarda vários kits em characterKits; cada kit tem o seu Caminho e Elemento.
// window.characterKit aponta SEMPRE para o objeto do kit ativo dentro de characterKits,
// por isso o editor de habilidades continua a funcionar sem saber da biblioteca.
// A biblioteca só aparece para o jogador quando o Mestre a libera (kitLibraryUnlocked).

function newKitId() {
    return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function normalizeKit(k, fallbackPath, fallbackElement) {
    k = (k && typeof k === 'object') ? k : {};
    return {
        id: k.id || newKitId(),
        path: window.entityPathsData[k.path] ? k.path : (fallbackPath || 'A Guerra'),
        element: window.elementsData[k.element] ? k.element : (fallbackElement || 'Físico'),
        title: k.title || "",
        customQuote: k.customQuote || "",
        bannerUrl: k.bannerUrl || "",
        // Com id, para juntar mudanças de dois aparelhos habilidade a habilidade.
        passives: withItemIds((Array.isArray(k.passives) ? k.passives : []).filter(Boolean), 'p-antiga'),
        skills: withItemIds((Array.isArray(k.skills) ? k.skills : []).filter(Boolean), 'h-antiga'),
        // Caminho/Elemento já confirmados? Kits antigos contam como confirmados.
        pathChosen: k.pathChosen !== undefined ? !!k.pathChosen : true
    };
}

function resetKitLibrary() {
    const first = normalizeKit({ pathChosen: false }, 'A Guerra', 'Físico');
    window.characterKits = [first];
    window.activeKitId = first.id;
    window.characterKit = first;
    window.kitLibraryUnlocked = false;
}

// Lê os kits de uma ficha salva. Fichas antigas (só com "kit") viram uma biblioteca de 1 kit.
function loadKitLibraryFromData(data) {
    const legacyPath = data.entityPath || 'A Guerra';
    const legacyElement = data.charElement || 'Físico';
    let kits;
    if (Array.isArray(data.kits) && data.kits.length > 0) {
        kits = data.kits.map(k => normalizeKit(k, legacyPath, legacyElement));
    } else {
        kits = [normalizeKit({ ...(data.kit || {}), path: legacyPath, element: legacyElement }, legacyPath, legacyElement)];
    }
    window.characterKits = kits;
    const active = kits.find(k => k.id === data.activeKitId) || kits[0];
    window.activeKitId = active.id;
    window.characterKit = active;
    window.kitLibraryUnlocked = !!data.kitLibraryUnlocked;
}

// Põe o Caminho/Elemento do kit ativo nos campos que o resto do código lê.
function applyActiveKitToSheet() {
    document.getElementById('entity-path').value = window.characterKit.path;
    document.getElementById('char-element').value = window.characterKit.element;
}

function canSeeKitLibrary() {
    return window.kitLibraryUnlocked || isMasterSession;
}

// Com as formas ocultas, o jogador só escolhe Caminho/Elemento até confirmar (personagem novo).
function canEditKitForm() {
    return isMasterSession || window.kitLibraryUnlocked || !window.characterKit.pathChosen;
}

function updateKitFormLock() {
    const editable = canEditKitForm();
    ['entity-path', 'char-element'].forEach(id => {
        const sel = document.getElementById(id);
        if (sel) sel.disabled = !editable;
    });
    const lockNote = document.getElementById('kit-form-lock-note');
    const confirmBox = document.getElementById('kit-form-confirm');
    if (lockNote) lockNote.classList.toggle('hidden', editable);
    if (confirmBox) {
        // Só o jogador com escolha pendente precisa de confirmar.
        const needsConfirm = !window.characterKit.pathChosen && !isMasterSession && !window.kitLibraryUnlocked;
        confirmBox.classList.toggle('hidden', !needsConfirm);
        confirmBox.classList.toggle('flex', needsConfirm);
    }
}

window.confirmKitForm = async function() {
    const kit = window.characterKit;
    const ok = await askConfirm(`Confirmar ${kit.path} · ${kit.element}? Depois disto só o Mestre pode mudar o Caminho e o Elemento.`);
    if (!ok) return;
    kit.pathChosen = true;
    updateKitFormLock();
    markDirtyAndSave();
    showToast(`Forma confirmada: ${kit.path} · ${kit.element}`, "success");
};

// Ao trocar de forma o PV/PP máximo pode baixar: o atual não pode ficar acima dele.
function clampVitalsToMax() {
    for (const [currentId, maxId] of [['current-pv', 'max-pv'], ['current-pp', 'max-pp']]) {
        const input = document.getElementById(currentId);
        const max = parseInt(document.getElementById(maxId).innerText, 10) || 0;
        if ((parseInt(input.value, 10) || 0) > max) input.value = max;
    }
    updateVitalProgressBars();
}

function refreshKitViews() {
    calculateVitals();
    clampVitalsToMax();
    updateElementInfoUI();
    if (window.isEditingKit) renderKitEditorInputs();
    renderKitLibrary();
    renderKitShowroom();
}

window.useKit = async function(kitId) {
    if (kitId === window.activeKitId) return;
    const kit = window.characterKits.find(k => k.id === kitId);
    if (!kit) return;
    const label = kit.title || `${kit.path} · ${kit.element}`;
    const ok = await askConfirm(`Assumir a forma "${label}"? O Caminho e o Elemento do personagem passam a ser ${kit.path} · ${kit.element}.`);
    if (!ok) return;
    window.activeKitId = kit.id;
    window.characterKit = kit;
    applyActiveKitToSheet();
    refreshKitViews();
    markDirtyAndSave();
    showToast(`Forma ativa: ${label}`, "success");
};

window.createKit = function() {
    if (!canSeeKitLibrary()) return;
    const kit = normalizeKit({ title: "Nova Forma", pathChosen: false }, window.characterKit.path, window.characterKit.element);
    window.characterKits.push(kit);
    window.activeKitId = kit.id;
    window.characterKit = kit;
    applyActiveKitToSheet();
    if (!window.isEditingKit) toggleKitEditMode();
    refreshKitViews();
    markDirtyAndSave();
    showToast("Nova forma criada. Escolha o Caminho e o Elemento no editor.", "info");
};

window.deleteActiveKit = async function() {
    if (window.characterKits.length <= 1) {
        showToast("A ficha precisa de pelo menos um kit.", "error");
        return;
    }
    const label = window.characterKit.title || `${window.characterKit.path} · ${window.characterKit.element}`;
    const ok = await askConfirm(`Apagar o kit "${label}" e todas as suas habilidades?`);
    if (!ok) return;
    window.characterKits = window.characterKits.filter(k => k.id !== window.activeKitId);
    window.characterKit = window.characterKits[0];
    window.activeKitId = window.characterKit.id;
    applyActiveKitToSheet();
    refreshKitViews();
    markDirtyAndSave();
};

function renderKitLibrary() {
    const bar = document.getElementById('kit-library-bar');
    const list = document.getElementById('kit-library-list');
    const delBtn = document.getElementById('btn-delete-kit');
    if (delBtn) delBtn.classList.toggle('hidden', !canSeeKitLibrary() || window.characterKits.length <= 1);
    updateKitFormLock();
    if (!bar || !list) return;
    if (!canSeeKitLibrary()) {
        bar.classList.add('hidden');
        return;
    }
    bar.classList.remove('hidden');
    list.innerHTML = window.characterKits.map((k, idx) => {
        const active = k.id === window.activeKitId;
        const title = k.title && k.title.trim() ? k.title : `Forma ${idx + 1}`;
        return `
            <button type="button" data-kit-id="${escapeHtml(k.id)}" onclick="useKit(this.dataset.kitId)"
                class="text-left px-3 py-2 border ${active ? 'border-accent' : 'border-zinc-800 hover:border-white'} transition min-w-[160px]">
                <span class="block text-base ${active ? 'text-accent' : 'text-white'}">${escapeHtml(title)}</span>
                <span class="flex items-center gap-1 text-xs italic text-zinc-400">${icon(k.element, 13)} <span ${pathKitColorAttr(k.path)}>${escapeHtml(k.path)}</span> · ${escapeHtml(k.element)}${active ? ' · ativa' : ''}</span>
            </button>
        `;
    }).join('');
}

window.toggleKitEditMode = function() {
    window.isEditingKit = !window.isEditingKit;
    const editor = document.getElementById('kit-editor-container');
    const btn = document.getElementById('btn-toggle-kit-edit');
    if (window.isEditingKit) {
        editor.classList.remove('hidden');
        btn.innerText = "Fechar Editor";
        renderKitEditorInputs();
    } else {
        editor.classList.add('hidden');
        btn.innerText = "Editar Kit";
    }
    renderKitShowroom();
};

window.syncKitHeaderFromInputs = function() {
    window.characterKit.title = document.getElementById('kit-edit-title').value;
    window.characterKit.customQuote = document.getElementById('kit-edit-quote').value;
    renderKitShowroom();
    markDirtyAndSave();
};

// ================= IMAGENS DO KIT (capa, passivas, habilidades) =================
// Cada imagem pode ser um link ou uma foto enviada do aparelho, guardada num documento
// próprio do Firestore (ver uploadImageFile em estado.js). target: 'banner' | 'passive' | 'skill'.
const KIT_IMAGE_LIMITS = {
    banner: { maxWidth: 1600, maxHeight: 900, maxBytes: 260 * 1024 },
    passive: { maxWidth: 1000, maxHeight: 750, maxBytes: 180 * 1024 },
    skill: { maxWidth: 1000, maxHeight: 750, maxBytes: 180 * 1024 }
};

function getKitImageOwner(target, idx) {
    const kit = window.characterKit;
    if (target === 'banner') return { obj: kit, field: 'bannerUrl' };
    if (target === 'passive' && kit.passives[idx]) return { obj: kit.passives[idx], field: 'imageUrl' };
    if (target === 'skill' && kit.skills[idx]) return { obj: kit.skills[idx], field: 'imageUrl' };
    return null;
}

function kitImageFieldHtml(target, idx, value) {
    value = typeof value === 'string' ? value : '';
    const hasImage = isImageSource(value);
    const uploaded = isUploadedImage(value);
    return `
        <div class="kit-image-field" data-kit-image="${target}-${idx}">
            <div class="kit-image-thumb">${hasImage ? `<img ${imgSrcAttr(value)} alt="">` : '<span>sem imagem</span>'}</div>
            <div class="flex-1 min-w-0 space-y-1.5">
                <div class="flex flex-wrap items-center gap-3">
                    <label class="px-3 py-1.5 text-xs uppercase tracking-wider border border-zinc-600 hover:border-white rounded font-bold cursor-pointer">
                        Enviar imagem
                        <input type="file" accept="image/*" class="hidden" onchange="onKitImageFile(event, '${target}', ${idx})">
                    </label>
                    ${value ? `<button type="button" onclick="setKitImage('${target}', ${idx}, '')" class="text-[11px] text-zinc-500 hover:text-red-400 underline">Remover imagem</button>` : ''}
                </div>
                <input type="text" value="${uploaded ? '' : escapeHtml(value)}" placeholder="${uploaded ? 'imagem enviada do aparelho ✓' : 'ou cole um link (https://...)'}" aria-label="Link da imagem" data-focus="img-${target}-${idx}" oninput="onKitImageLink(this, '${target}', ${idx})" class="w-full p-2 text-xs border rounded">
                <p class="kit-image-status text-[11px] italic text-zinc-500" aria-live="polite"></p>
            </div>
        </div>
    `;
}

function renderKitImageField(target, idx) {
    const owner = getKitImageOwner(target, idx);
    const el = document.querySelector(`[data-kit-image="${target}-${idx}"]`);
    if (owner && el) el.outerHTML = kitImageFieldHtml(target, idx, owner.obj[owner.field]);
}

window.setKitImage = function(target, idx, value) {
    const owner = getKitImageOwner(target, idx);
    if (!owner) return;
    owner.obj[owner.field] = value;
    renderKitImageField(target, idx);
    renderKitShowroom();
    markDirtyAndSave();
};

// Enquanto se escreve o link, só a miniatura é atualizada (para não perder o foco do campo).
window.onKitImageLink = function(input, target, idx) {
    const owner = getKitImageOwner(target, idx);
    if (!owner) return;
    const value = input.value.trim();
    owner.obj[owner.field] = value;
    input.placeholder = 'ou cole um link (https://...)';
    const thumb = input.closest('[data-kit-image]').querySelector('.kit-image-thumb');
    thumb.innerHTML = isImageSource(value) ? `<img ${imgSrcAttr(value)} alt="">` : '<span>sem imagem</span>';
    renderKitShowroom();
    markDirtyAndSave();
};

window.onKitImageFile = async function(event, target, idx) {
    const file = event.target.files && event.target.files[0];
    const field = event.target.closest('[data-kit-image]');
    event.target.value = '';
    if (!file || !field) return;
    field.querySelector('.kit-image-status').textContent = 'Enviando imagem...';
    const kitId = window.activeKitId;
    const list = target === 'passive' ? 'passives' : 'skills';
    const itemId = target === 'banner' ? '' : window.characterKit[list][idx].id;
    try {
        const { ref, bytes } = await uploadImageFile(file, KIT_IMAGE_LIMITS[target]);
        // Enquanto enviava, a lista pode ter mudado de ordem: acha de novo pelo id.
        if (window.activeKitId !== kitId) throw new Error('kit-changed');
        if (itemId) idx = window.characterKit[list].findIndex(x => x.id === itemId);
        setKitImage(target, idx, ref);
        const status = document.querySelector(`[data-kit-image="${target}-${idx}"] .kit-image-status`);
        if (status) status.textContent = `Imagem enviada (${Math.round(bytes / 1024)} KB).`;
    } catch (e) {
        console.error(e);
        if (e.message === 'kit-changed') showToast('A forma ativa mudou durante o envio, e a imagem não foi colocada. Envie de novo.', 'error');
        else field.querySelector('.kit-image-status').textContent = imageUploadErrorMessage(e);
    }
};

function renderKitEditorInputs() {
    keepFocus(document.getElementById('kit-editor-container'), drawKitEditorInputs);
}

function drawKitEditorInputs() {
    updateKitFormLock();
    document.getElementById('kit-edit-title').value = window.characterKit.title || '';
    document.getElementById('kit-edit-quote').value = window.characterKit.customQuote || '';
    document.getElementById('kit-banner-field').innerHTML = kitImageFieldHtml('banner', 0, window.characterKit.bannerUrl);

    const passivesContainer = document.getElementById('kit-passives-editor-list');
    passivesContainer.innerHTML = '';
    window.characterKit.passives.forEach((pas, idx) => {
        const div = document.createElement('div');
        div.className = 'p-4 border border-zinc-800 rounded bg-black space-y-3';
        div.innerHTML = `
            <div class="flex justify-between items-center gap-2">
                <input type="text" value="${escapeHtml(pas.name)}" placeholder="Nome da Passiva" data-focus="${escapeHtml(pas.id)}:name" oninput="updateKitPassive(${idx}, 'name', this.value)" class="w-full p-2 text-sm font-bold border rounded">
                <button type="button" onclick="removeKitPassive(${idx})" class="px-3 py-2 text-xs border border-red-900 text-red-400 hover:bg-red-950 rounded font-bold">Remover</button>
            </div>
            <input type="text" value="${escapeHtml(pas.quote || '')}" placeholder="Frase em itálico opcional..." data-focus="${escapeHtml(pas.id)}:quote" oninput="updateKitPassive(${idx}, 'quote', this.value)" class="w-full p-2 text-xs italic border rounded">
            <textarea rows="2" placeholder="Texto livre / Efeito da Passiva..." data-focus="${escapeHtml(pas.id)}:desc" oninput="updateKitPassive(${idx}, 'desc', this.value)" class="w-full p-2 text-sm border rounded">${escapeHtml(pas.desc || '')}</textarea>
            <textarea rows="2" placeholder="Aplicação (Opcional)..." data-focus="${escapeHtml(pas.id)}:application" oninput="updateKitPassive(${idx}, 'application', this.value)" class="w-full p-2 text-sm border rounded">${escapeHtml(pas.application || '')}</textarea>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Imagem da Passiva (Opcional)</label>
                ${kitImageFieldHtml('passive', idx, pas.imageUrl)}
            </div>
        `;
        passivesContainer.appendChild(div);
    });

    const skillsContainer = document.getElementById('kit-skills-editor-list');
    skillsContainer.innerHTML = '';
    window.characterKit.skills.forEach((sk, idx) => {
        const div = document.createElement('div');
        div.className = 'p-4 border border-zinc-800 rounded bg-black space-y-3';
        div.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div class="md:col-span-2">
                    <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Título da Habilidade</label>
                    <input type="text" value="${escapeHtml(sk.title)}" data-focus="${escapeHtml(sk.id)}:title" oninput="updateKitSkill(${idx}, 'title', this.value)" class="w-full p-2 text-sm font-bold border rounded">
                </div>
                <div>
                    <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Custo de PP</label>
                    <input type="number" value="${sk.cost !== undefined ? sk.cost : 15}" min="0" data-focus="${escapeHtml(sk.id)}:cost" oninput="updateKitSkill(${idx}, 'cost', this.value)" class="w-full p-2 text-sm border rounded text-center">
                </div>
                <div class="flex items-end justify-end">
                    <button type="button" onclick="removeKitSkill(${idx})" class="w-full py-2 text-xs border border-red-900 text-red-400 hover:bg-red-950 rounded font-bold">Apagar</button>
                </div>
            </div>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Frase / Citação em Itálico</label>
                <input type="text" value="${escapeHtml(sk.quote)}" data-focus="${escapeHtml(sk.id)}:quote" oninput="updateKitSkill(${idx}, 'quote', this.value)" class="w-full p-2 text-sm italic border rounded">
            </div>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Efeito:</label>
                <textarea rows="3" data-focus="${escapeHtml(sk.id)}:effect" oninput="updateKitSkill(${idx}, 'effect', this.value)" class="w-full p-2.5 text-sm border rounded">${escapeHtml(sk.effect)}</textarea>
            </div>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Aplicação: (Use '•' no início da linha para criar tópicos)</label>
                <textarea rows="4" data-focus="${escapeHtml(sk.id)}:application" oninput="updateKitSkill(${idx}, 'application', this.value)" class="w-full p-2.5 text-sm border rounded">${escapeHtml(sk.application)}</textarea>
            </div>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Fórmula de Dano/Dados (Ex: 20d6+50)</label>
                <input type="text" value="${escapeHtml(sk.dice)}" placeholder="Ex: 15d6+30" data-focus="${escapeHtml(sk.id)}:dice" oninput="updateKitSkill(${idx}, 'dice', this.value)" class="w-full p-2 text-xs border rounded">
            </div>
            <div>
                <label class="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Imagem Ilustrativa (Opcional)</label>
                ${kitImageFieldHtml('skill', idx, sk.imageUrl)}
            </div>
        `;
        skillsContainer.appendChild(div);
    });
}

window.addKitPassive = function() {
    window.characterKit.passives.push({ id: randomImageId(), name: "Nova Passiva", quote: "", desc: "", application: "", imageUrl: "" });
    renderKitEditorInputs();
    renderKitShowroom();
    markDirtyAndSave();
};

// Só pergunta se há algo escrito para perder.
function confirmRemoveFromKit(item, texts, defaultName) {
    const name = String(item.name || item.title || '').trim();
    const written = [...texts, item.imageUrl].some(v => String(v || '').trim()) || (name && !defaultName.test(name));
    return written ? askConfirm(`Apagar "${name || 'sem nome'}" do kit, com todo o texto?`) : true;
}

// Pelo id: a lista pode ter mudado (outro aparelho) enquanto a pergunta estava aberta.
function removeFromKits(list, id) {
    window.characterKit[list] = window.characterKit[list].filter(x => x.id !== id);
}

window.removeKitPassive = async function(idx) {
    const pas = window.characterKit.passives[idx];
    if (!pas || !(await confirmRemoveFromKit(pas, [pas.quote, pas.desc, pas.application], /^Nova Passiva$/))) return;
    removeFromKits('passives', pas.id);
    renderKitEditorInputs();
    renderKitShowroom();
    markDirtyAndSave();
};

window.updateKitPassive = function(idx, field, val) {
    if (!window.characterKit.passives[idx]) return;
    window.characterKit.passives[idx][field] = val;
    renderKitShowroom();
    markDirtyAndSave();
};

window.addKitActiveSkill = function() {
    const nextNum = window.characterKit.skills.length + 1;
    window.characterKit.skills.push({
        id: randomImageId(),
        title: `Habilidade ${nextNum}`,
        cost: 15,
        quote: "",
        effect: "",
        application: "",
        dice: "",
        imageUrl: ""
    });
    renderKitEditorInputs();
    renderKitShowroom();
    markDirtyAndSave();
};

window.removeKitSkill = async function(idx) {
    const sk = window.characterKit.skills[idx];
    if (!sk || !(await confirmRemoveFromKit(sk, [sk.quote, sk.effect, sk.application, sk.dice], /^Habilidade \d+$/))) return;
    removeFromKits('skills', sk.id);
    renderKitEditorInputs();
    renderKitShowroom();
    markDirtyAndSave();
};

window.updateKitSkill = function(idx, field, val) {
    if (!window.characterKit.skills[idx]) return;
    if (field === 'cost') {
        window.characterKit.skills[idx][field] = parseInt(val, 10) || 0;
    } else {
        window.characterKit.skills[idx][field] = val;
    }
    renderKitShowroom();
    markDirtyAndSave();
};

window.renderKitShowroom = function() {
    const container = document.getElementById('kit-showroom-container');
    if (!container) return;

    const pathName = document.getElementById('entity-path').value || "A Guerra";
    const pathObj = window.entityPathsData[pathName] || window.entityPathsData["A Guerra"];
    const elName = document.getElementById('char-element').value || "Físico";
    const charName = document.getElementById('char-name').value.trim() || "Personagem";

    // Apply subtle Elemental Aura to Kit Container
    const glowColor = `color-mix(in srgb, ${elementAccentColors[elName] || '#ffffff'} 28%, transparent)`;
    container.style.boxShadow = `0 0 35px ${glowColor}`;

    const displayTitle = (window.characterKit.title && window.characterKit.title.trim()) ? window.characterKit.title : charName;
    const displayQuote = (window.characterKit.customQuote && window.characterKit.customQuote.trim()) ? window.characterKit.customQuote : pathObj.quote;

    const curPp = document.getElementById('current-pp').value || 0;
    const maxPp = document.getElementById('max-pp').innerText || 0;
    const ppDisp = document.getElementById('kit-pp-display');
    const maxPpDisp = document.getElementById('kit-max-pp-display');
    if (ppDisp) ppDisp.innerText = curPp;
    if (maxPpDisp) maxPpDisp.innerText = maxPp;

    let html = `
        <div class="space-y-4 border-b border-zinc-900 pb-8">
            <h1 class="text-4xl sm:text-6xl md:text-7xl font-normal tracking-tight text-white leading-none ${getPathStyle(pathName).rgb ? rgbClassFor(pathName) : ''}">${escapeHtml(displayTitle)}</h1>
            <div class="pt-2 space-y-2">
                <h2 class="text-2xl sm:text-3xl font-normal text-white"><span ${pathKitColorAttr(pathName)}>${escapeHtml(pathName)}</span> <span class="text-lg text-zinc-400">• ${escapeHtml(elName)}</span></h2>
                <p class="italic text-zinc-200 text-base sm:text-lg leading-relaxed">"${escapeHtml(displayQuote)}"</p>
            </div>

            <div class="mt-4 p-4 border border-zinc-900 bg-zinc-950/60 rounded space-y-1.5">
                <p class="text-xs uppercase tracking-widest text-zinc-400 font-bold">Arquétipo do Caminho • ${escapeHtml(pathName)}</p>
                <p class="text-sm text-zinc-200"><strong>Função Principal:</strong> ${escapeHtml(pathObj.role)}</p>
            </div>
        </div>
    `;

    if (window.characterKit.passives && window.characterKit.passives.length > 0) {
        html += `<div class="space-y-10 border-b border-zinc-900 pb-8">`;
        window.characterKit.passives.forEach(pas => {
            const pTitle = pas.name ? `${escapeHtml(pas.name)} - Passiva` : `Passiva`;
            html += `
                <div class="space-y-4">
                    <h3 class="text-2xl sm:text-4xl font-normal text-white">${pTitle}</h3>
                    ${pas.quote ? `<p class="italic text-zinc-200 text-base sm:text-lg">${escapeHtml(pas.quote)}</p>` : ''}
                    ${pas.desc ? `
                        <div class="space-y-2">
                            ${pas.application ? `<h4 class="text-2xl sm:text-3xl font-normal text-white">Efeito:</h4>` : ''}
                            <div class="text-base sm:text-lg space-y-2 text-zinc-100">
                                ${formatMultilineText(pas.desc)}
                            </div>
                        </div>
                    ` : ''}
                    ${pas.application ? `
                        <div class="space-y-2 pt-1">
                            <h4 class="text-xl sm:text-2xl font-normal text-white">Aplicação:</h4>
                            <div class="text-base sm:text-lg text-zinc-100">
                                ${formatMultilineText(pas.application)}
                            </div>
                        </div>
                    ` : ''}
                    ${isImageSource(pas.imageUrl) ? `
                        <div class="pt-3 overflow-hidden rounded border border-zinc-900">
                            <img ${imgSrcAttr(pas.imageUrl)} alt="${escapeHtml(pas.name)}" class="w-full max-h-80 object-cover">
                        </div>
                    ` : ''}
                </div>
            `;
        });
        html += `</div>`;
    }

    if (isImageSource(window.characterKit.bannerUrl)) {
        html += `
            <div class="my-6 overflow-hidden rounded border border-zinc-900">
                <img ${imgSrcAttr(window.characterKit.bannerUrl)} alt="Arte do Kit" class="w-full max-h-96 object-cover">
            </div>
        `;
    }

    if (window.characterKit.skills && window.characterKit.skills.length > 0) {
        html += `<div class="space-y-12">`;
        window.characterKit.skills.forEach((sk, idx) => {
            const costVal = sk.cost !== undefined ? sk.cost : 0;
            const headerLine = `${escapeHtml(sk.title || 'Habilidade')} - Habilidade / ${costVal} PP`;
            html += `
                <div class="space-y-5 border-b border-zinc-900/80 pb-10 last:border-b-0">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <h3 class="text-2xl sm:text-4xl font-normal text-white leading-tight">${headerLine}</h3>
                        <div class="flex flex-wrap gap-2">
                            <button type="button" onclick="useKitSkill(${idx})" class="px-3.5 py-2 text-xs uppercase tracking-widest border border-zinc-600 bg-zinc-950 hover:border-white text-white font-bold rounded transition">
                                ⚡ Ativar (-${costVal} PP)${sk.dice ? ` [${escapeHtml(sk.dice)}]` : ''}
                            </button>
                        </div>
                    </div>

                    ${sk.quote ? `<p class="italic text-zinc-200 text-base sm:text-lg">${escapeHtml(sk.quote)}</p>` : ''}

                    ${sk.effect ? `
                        <div class="space-y-2 pt-1">
                            <h4 class="text-2xl sm:text-3xl font-normal text-white">Efeito:</h4>
                            <div class="text-base sm:text-lg text-zinc-100">
                                ${formatMultilineText(sk.effect)}
                            </div>
                        </div>
                    ` : ''}

                    ${sk.application ? `
                        <div class="space-y-2 pt-1">
                            <h4 class="text-xl sm:text-2xl font-normal text-white">Aplicação:</h4>
                            <div class="text-base sm:text-lg text-zinc-100">
                                ${formatMultilineText(sk.application)}
                            </div>
                        </div>
                    ` : ''}

                    ${sk.dice ? `
                        <p class="text-sm text-zinc-300 pt-1 font-bold">
                            ${escapeHtml(sk.title)} -${escapeHtml(sk.dice)}
                        </p>
                    ` : ''}

                    ${isImageSource(sk.imageUrl) ? `
                        <div class="pt-4 overflow-hidden rounded border border-zinc-900">
                            <img ${imgSrcAttr(sk.imageUrl)} alt="${escapeHtml(sk.title)}" class="w-full max-h-80 object-cover">
                        </div>
                    ` : ''}
                </div>
            `;
        });
        html += `</div>`;
    } else if (!window.characterKit.passives || window.characterKit.passives.length === 0) {
        html += `
            <div class="text-center py-12 space-y-4">
                <p class="text-zinc-400 text-lg italic">O Kit de Habilidades deste personagem ainda está vazio.</p>
                <div class="flex justify-center gap-3">
                    <button type="button" onclick="toggleKitEditMode()" class="px-5 py-2.5 text-xs uppercase tracking-widest bg-white text-black font-bold rounded">+ Criar Kit de Habilidades</button>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
};

// Rola fórmulas como d20, 3d8+10 ou 2d6+1d8+5. Devolve null se não entender (ver diceHelpHtml).
function parseAndRollFormula(formula) {
    const clean = String(formula || '').toLowerCase().replace(/\s+/g, '').replace(/−/g, '-');
    if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(clean) || !clean.includes('d')) return null;

    const rolls = [];
    let sum = 0;
    let mod = 0;
    for (const [, sign, count, sides, flat] of clean.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
        const factor = sign === '-' ? -1 : 1;
        if (flat !== undefined) {
            mod += factor * parseInt(flat, 10);
            continue;
        }
        const n = count === '' ? 1 : parseInt(count, 10);
        const faces = parseInt(sides, 10);
        if (n < 1 || n > 500 || faces < 1) return null;
        for (let k = 0; k < n; k++) {
            const r = Math.floor(Math.random() * faces) + 1;
            rolls.push(r);
            sum += factor * r;
        }
    }
    return { total: sum + mod, baseTotal: sum + mod, rolls, mod, formula: clean };
}

// Aviso para quando há algo escrito em "dados" mas não dá para rolar.
function diceHelpHtml(formula) {
    return `<p class="text-sm text-amber-200 mt-2">Não entendi os dados "${escapeHtml(String(formula).trim())}", então não rolei. Use só dados e números, como d20, 3d8+10 ou 2d6+1d8+5.</p>`;
}
window.useKitSkill = function(index) {
    const sk = window.characterKit.skills[index];
    if (!sk) return;

    const cost = parseInt(sk.cost, 10) || 0;
    const ppInput = document.getElementById('current-pp');
    let currentPp = parseInt(ppInput.value, 10) || 0;

    if (currentPp < cost) {
        showToast(`PP insuficiente! Você precisa de ${cost} PP (tem ${currentPp} PP).`, "error");
        return;
    }

    currentPp -= cost;
    ppInput.value = currentPp;
    updateVitalProgressBars();
    renderKitShowroom();
    markDirtyAndSave();

    const charName = document.getElementById('char-name').value.trim() || window.characterKit.title || 'Personagem';
    const rollResult = parseAndRollFormula(sk.dice);

    let modalHtml = `
        <p class="text-sm text-zinc-400">${escapeHtml(charName)} ativou</p>
        <p class="text-xl font-bold text-white">${escapeHtml(sk.title || 'Habilidade')}</p>
        <p class="text-xs text-blue-400">Custo: -${cost} PP (PP Restante: ${currentPp})</p>
    `;

    let logSummary = `Ativou ${sk.title || 'Habilidade'} (-${cost} PP)`;

    if (rollResult) {
        const modStr = rollResult.mod > 0 ? ` + ${rollResult.mod}` : (rollResult.mod < 0 ? ` - ${Math.abs(rollResult.mod)}` : '');
        modalHtml += `
            <p class="text-3xl font-bold my-2 text-white">Resultado: ${rollResult.total}</p>
            <p class="text-xs text-zinc-400">Fórmula (${rollResult.formula}): [${rollResult.rolls.join(', ')}]${modStr}</p>
        `;
        logSummary += ` | Rolagem: ${rollResult.total} (${rollResult.formula}: [${rollResult.rolls.join(', ')}]${modStr})`;
    } else if (sk.dice && sk.dice.trim()) {
        modalHtml += diceHelpHtml(sk.dice);
    }

    document.getElementById('dice-result-content').innerHTML = modalHtml;
    document.getElementById('dice-modal').classList.remove('hidden');
    applyDiceModalAnimation(false, false);

    logPlayerRoll({
        charName,
        type: "Kit",
        title: sk.title || "Habilidade",
        total: rollResult ? rollResult.total : `${cost} PP`,
        details: logSummary
    });
};
