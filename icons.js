// Ícones dos elementos e efeitos do Jornada RPG (traço fino, desenhados para o site).
// Também guarda as cores de cada elemento (estilo Honkai: Star Rail), usadas pelos arquivos de js/.
(function () {
    const colors = {
        "Físico": "#C8C8C8", // cinza-prata (Físico)
        "Fogo": "#E8553B",   // vermelho-alaranjado (Fogo)
        "Água": "#3F8CE8",   // azul (sem equivalente: azul mais fundo que o Gelo)
        "Terra": "#B9874E",  // castanho-terra (sem equivalente)
        "Vento": "#4FD1A1",  // verde-jade (Vento)
        "Raio": "#C15BE3",   // roxo-magenta (Raio)
        "Gelo": "#7FD3F7",   // azul-gelo claro (Gelo)
        "Luz": "#F2D24B",    // amarelo-dourado (Imaginário)
        "Vazio": "#6C5CE7",  // índigo-violeta (Quântico)
        "Escudo": "#FCD34D"  // escudo / barreira
    };

    // Desenhos num quadro 24x24; a cor vem de currentColor.
    const paths = {
        "Físico": '<path d="M4 18 18 4"/><path d="M9 20 20 9"/><path d="M4 13 13 4"/>',
        "Fogo": '<path d="M12 3c.8 3.6 5 5.2 5 10a5 5 0 0 1-10 0c0-2.6 1.4-3.8 2-5.4.9 1.4 1.6 2.4 2.6 2.6C12.2 8 11.2 5.6 12 3z"/>',
        "Água": '<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z"/><path d="M9 15.2c1 .9 2 .9 3 0s2-.9 3 0"/>',
        "Terra": '<path d="M3 19 9.5 8l3.5 6 2.5-4L21 19z"/><path d="M8 19l1.5-3"/>',
        "Vento": '<path d="M3 9h11a3 3 0 1 0-3-3"/><path d="M3 15h14a3 3 0 1 1-3 3"/><path d="M3 12h8"/>',
        "Raio": '<path d="M13 3 5.5 13.5h6L10 21l8.5-11h-6z"/>',
        "Gelo": '<path d="M12 3v18"/><path d="M4.2 7.5l15.6 9"/><path d="M4.2 16.5l15.6-9"/><path d="M9.6 4.6 12 7l2.4-2.4"/><path d="M9.6 19.4 12 17l2.4 2.4"/>',
        "Luz": '<path d="M12 2.5l1.9 7.6 7.6 1.9-7.6 1.9-1.9 7.6-1.9-7.6L2.5 12l7.6-1.9z"/>',
        "Vazio": '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17" stroke-dasharray="2 3"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
        "Escudo": '<path d="M12 3 5 6v5c0 4.6 3 8 7 10 4-2 7-5.4 7-10V6z"/>'
    };

    // Nome do efeito (como aparece nas condições) -> ícone do elemento que o causa.
    const statusRules = [
        [/^slow/i, "Água"],
        [/queimadura/i, "Fogo"],
        [/desequil/i, "Terra"],
        [/cisalhamento/i, "Vento"],
        [/choque/i, "Raio"],
        [/congela/i, "Gelo"],
        [/sangramento/i, "Físico"],
        [/ofuscamento/i, "Luz"],
        [/anula/i, "Vazio"],
        [/escudo/i, "Escudo"]
    ];

    function icon(name, size) {
        const body = paths[name];
        if (!body) return '';
        const px = size || 16;
        return `<svg class="jr-icon" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="color:${colors[name]}" aria-hidden="true">${body}</svg>`;
    }

    function iconForStatus(statusName, size) {
        const rule = statusRules.find(([re]) => re.test(String(statusName || '')));
        return rule ? icon(rule[1], size) : '';
    }

    window.elementColors = colors;
    window.JornadaIcons = { element: icon, forStatus: iconForStatus };
})();
