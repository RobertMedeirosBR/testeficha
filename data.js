// Caminhos da Entidade: textos completos do documento "Sistema – Caminhos Jornada RPG".
// Cada mecânica é "Título: descrição" (o guia mostra o título em destaque).
window.entityPathsData = {
    "A Guerra": {
        pvBase: 250, pvGain: 50, ppBase: 50, ppGain: 10,
        quote: "A paz é o luxo dos fracos; o conflito é a fornalha inescapável onde a verdadeira força é forjada.",
        role: "Dano Massivo (Burst Damage) e Risco vs Recompensa.",
        mechanics: [
            "Sacrifício e Fúria: Mecânicas ativas que permitem ao combatente consumir seus próprios Pontos de Vida (HP) ou defesas para potencializar ataques, trocando segurança por multiplicadores de dano absurdos.",
            "Dano Massivo de Alvo Único: Foco em eliminar ameaças prioritárias rapidamente (Single-Target) através de golpes devastadores que podem penetrar armaduras ou ignorar resistências inimigas.",
            "Frenesi de Combate: Habilidades passivas que aumentam drasticamente o poder de ataque, a chance de acerto crítico e a ferocidade do usuário quanto mais dano ele recebe ou quanto menor estiver a sua barra de vida."
        ]
    },
    "A Fome": {
        pvBase: 250, pvGain: 50, ppBase: 50, ppGain: 10,
        quote: "O vazio não é a ausência de algo, é uma boca aberta clamando para ser preenchida. Toda matéria e energia no universo são apenas alimento aguardando para ser consumido.",
        role: "Dano Contínuo (DoT) e Vampirismo (Lifesteal).",
        mechanics: [
            "Absorção Vital: Capacidade de drenar diretamente os Pontos de Vida (HP) e a estamina dos oponentes, curando a si mesmo ou recuperando recursos simultaneamente ao dano causado (Vampirismo).",
            "Dano ao Longo do Tempo (DoT): Aplicação de efeitos parasitários, sangramentos, toxinas ou marcas necróticas que continuam corroendo a vida dos inimigos a cada turno que passa, sem a necessidade de atacá-los novamente.",
            "Roubo de Atributos: Habilidades focadas em enfraquecer o alvo ao \"devorar\" seus atributos temporariamente. O combatente rouba força, velocidade ou defesa do inimigo e transfere para si mesmo, acumulando poder enquanto deixa o oponente exausto."
        ]
    },
    "A Evolução": {
        pvBase: 250, pvGain: 50, ppBase: 50, ppGain: 10,
        quote: "A estagnação é a verdadeira morte. Sobreviver é o ato constante de reescrever as próprias falhas até se tornar a versão perfeita de si mesmo.",
        role: "Buffs Crescentes (Stacking), Adaptação e Escalada de Poder.",
        mechanics: [
            "Acúmulo de Poder (Stacking): Mecânicas focadas em ganhar força progressiva. O combatente se torna mais perigoso a cada turno que passa, acumulando bônus passivos de dano, velocidade ou defesa sempre que ataca ou é atacado.",
            "Adaptação Reativa: Capacidade de desenvolver resistências temporárias a tipos específicos de dano ou efeitos de controle logo após ser atingido por eles, forçando os inimigos a mudarem de estratégia constantemente.",
            "Metamorfose e Aprimoramento: Habilidades que permitem alterar as próprias estatísticas no meio do combate (como sacrificar agilidade para ganhar resistência pesada), adaptando a função do personagem à necessidade exata do campo de batalha naquele momento."
        ]
    },
    "A Preservação": {
        pvBase: 300, pvGain: 60, ppBase: 80, ppGain: 15,
        quote: "A verdadeira eternidade não é imune ao ataque, ela simplesmente se recusa a ser destruída. Onde a lança encontra o escudo inflexível, o conflito termina.",
        role: "Escudos, Mitigação de Dano e Defesa Absoluta (Tank).",
        mechanics: [
            "Geração de Escudos: Capacidade de criar barreiras vitais ou físicas ao redor de si mesmo e de aliados, absorvendo completamente o impacto e o dano de ataques inimigos antes que atinjam os Pontos de Vida (HP).",
            "Provocação e Foco (Aggro): Mecânicas ativas para atrair a agressividade dos oponentes, forçando-os a direcionar seus golpes mais perigosos para o usuário, garantindo a segurança dos companheiros de equipe mais frágeis.",
            "Mitigação e Fortificação: Habilidades que não curam, mas reduzem drasticamente a porcentagem geral de dano recebido pelo grupo, além de conceder bônus massivos de resistência e imunidade contra ataques que quebram armaduras."
        ]
    },
    "A Cura": {
        pvBase: 100, pvGain: 20, ppBase: 150, ppGain: 30,
        quote: "A carne pode se romper e a alma pode trincar, mas a vida sempre se lembra da sua forma original. Curar não é o oposto da dor, é a teimosia absoluta de continuar existindo.",
        role: "Suporte, Cura e Sustentabilidade.",
        mechanics: [
            "Regeneração de HP: Capacidade de restaurar os Pontos de Vida (HP) de um ou múltiplos alvos instantaneamente, além de aplicar efeitos de cura contínua (regeneração passiva) ao início dos turnos.",
            "Purificação de Estados: Mecânica ativa para remover penalidades, efeitos de controle, venenos e quaisquer outros debuffs aplicados aos aliados.",
            "Sustento sob Pressão: Habilidades focadas em prolongar a durabilidade do grupo em combates longos, garantindo salvaguardas que evitam o nocaute imediato de companheiros de equipe."
        ]
    },
    "A Inteligência": {
        pvBase: 100, pvGain: 20, ppBase: 150, ppGain: 30,
        quote: "O universo não é um mistério a ser desvendado, é uma equação a ser resolvida.",
        role: "Dano em Área (AoE), Análise e Amplificação.",
        mechanics: [
            "Ataques em Área (AoE): Capacidade de atingir e causar dano a múltiplos alvos simultaneamente no campo de batalha, sendo a principal via para limpar hordas de inimigos.",
            "Análise de Vulnerabilidade: Mecânica ativa para escanear e calcular matematicamente os pontos fracos dos oponentes, expondo brechas na defesa deles.",
            "Amplificação de Dano: Habilidades que aumentam o dano recebido pelo alvo ou concedem bônus de acerto crítico para o grupo quando a fraqueza do inimigo é explorada."
        ]
    },
    "A Mentira": {
        pvBase: 100, pvGain: 20, ppBase: 150, ppGain: 30,
        quote: "A verdade é apenas a mentira que a maioria escolheu acreditar. Quando você controla a percepção, você controla a própria realidade.",
        role: "Ilusão, Evasão e Desorientação (Debuff).",
        mechanics: [
            "Ilusões e Engano: Capacidade de criar cópias falsas ou miragens no campo de batalha, forçando os inimigos a desperdiçarem seus ataques, turnos e habilidades poderosas em alvos inexistentes.",
            "Redirecionamento de Dano: Habilidades ativas que manipulam a mente do oponente, fazendo com que seus ataques sejam desviados, errem o alvo completamente ou até mesmo atinjam os próprios aliados do inimigo por engano.",
            "Desorientação (Debuff): Aplicação de penalidades que reduzem drasticamente a precisão, a percepção e o foco dos inimigos, cegando-os ou os deixando confusos e incapazes de formular estratégias coerentes."
        ]
    },
    "A Reminiscência": {
        pvBase: 100, pvGain: 20, ppBase: 150, ppGain: 30,
        quote: "O passado não é um túmulo de cinzas, é uma biblioteca de ecos. Aquilo que já foi vivido nunca desaparece, apenas aguarda o momento de ser repetido.",
        role: "Recriação de Ações, Cópias e Reversão (Echoes).",
        mechanics: [
            "Ecos do Passado: Capacidade de \"gravar\" ações, danos ou curas que já aconteceram no campo de batalha e repeti-los em turnos futuros, criando uma cascata de efeitos que o inimigo já achava ter superado.",
            "Cópia de Habilidades: Mecânicas que permitem espelhar ou absorver temporariamente os ataques, magias e técnicas que os oponentes (ou até mesmo aliados) acabaram de utilizar.",
            "Reversão de Estado: Habilidades temporais restritas que permitem voltar a condição física de um alvo para o estado exato em que ele estava em um turno anterior, podendo anular danos fatais recentes ou recuperar recursos recém-gastos."
        ]
    },
    "A Ordem": {
        pvBase: 150, pvGain: 30, ppBase: 100, ppGain: 20,
        quote: "O caos é apenas uma falha de cálculo esperando para ser corrigida pelas leis absolutas do universo.",
        role: "Controle de Grupo (Crowd Control) e Supressão.",
        mechanics: [
            "Supressão de Ações: Capacidade de paralisar, atordoar ou aprisionar inimigos, impedindo-os fisicamente ou mentalmente de agir durante seus turnos.",
            "Manipulação de Tempo: Habilidades focadas em atrasar a iniciativa dos oponentes, empurrando-os para o final da fila de combate e reduzindo drasticamente a velocidade deles.",
            "Imposição de Regras: Mecânicas de campo que punem os inimigos por realizarem certas ações (como atacar um aliado específico, curar ou se mover), aplicando debuffs automáticos ou dano imediato caso quebrem as \"leis\" impostas pelo combatente."
        ]
    },
    "O Espaço": {
        pvBase: 150, pvGain: 30, ppBase: 100, ppGain: 20,
        quote: "As correntes foram feitas para enferrujar e as gaiolas para serem quebradas. A verdadeira força nasce quando não há limites físicos para a expansão.",
        role: "Velocidade, Mobilidade e Manipulação de Turnos.",
        mechanics: [
            "Mobilidade Extrema e Evasão: Foco em se mover pelo campo de batalha sem restrições, utilizando velocidade bruta ou pequenos teletransportes para flanquear inimigos e se esquivar de ataques com alta eficiência.",
            "Aceleração de Ações (Avanço): Capacidade de aumentar drasticamente a velocidade da própria equipe, empurrando a iniciativa dos aliados para a frente na fila de combate para que eles ataquem antes dos oponentes ou ganhem turnos extras.",
            "Controle de Posição: Habilidades que alteram as distâncias físicas do confronto. O combatente pode afastar ameaças para longe, puxar alvos frágeis para perto ou trocar de lugar com aliados para salvá-los, ditando inteiramente o controle do mapa."
        ]
    },
    "A Diversão": {
        pvBase: 150, pvGain: 30, ppBase: 100, ppGain: 20,
        quote: "O cosmos não é um palco sério; é um cassino infinito. E o segredo para ganhar o jogo não é seguir as regras, mas rir enquanto as quebras.",
        role: "Aleatoriedade (RNG), Caos Controlado e Inversão de Sorte.",
        mechanics: [
            "Jogos de Azar (RNG): Habilidades que dependem de sorte ou geram efeitos aleatórios (como rolar dados para determinar o efeito do dano ou cura), podendo causar resultados catastróficos ou milagrosos.",
            "Manipulação da Sorte: Capacidade de forçar rolagens desfavoráveis aos inimigos ou garantir acertos críticos e vantagens para aliados, alterando as probabilidades do campo de batalha.",
            "Caos e Desestabilização: Habilidades que alteram as condições da partida de forma imprevisível — como trocar as posições de todos os combatentes, ataques extras, inverter os efeitos de buffs e debuffs, ou criar eventos inesperados que pegam tanto aliados quanto inimigos de surpresa."
        ]
    }
};

window.elementsData = {
    "Água": {
        effectName: "Slow",
        desc: "Reduz drasticamente a velocidade de movimento e a agilidade das ações do alvo, dificultando que ele desvie ou alcance os inimigos. Penalidade em testes de esquivas/defesa."
    },
    "Fogo": {
        effectName: "Queimadura",
        desc: "Causa um dano inicial de impacto muito alto ao quebrar a guarda e deixa o inimigo queimando com dano contínuo por 2 turnos."
    },
    "Terra": {
        effectName: "Desequilíbrio",
        desc: "Causa um impacto pesado que desestabiliza a postura do alvo, deixando-o vulnerável a ataques subsequentes."
    },
    "Vento": {
        effectName: "Cisalhamento de Vento",
        desc: "Aplica um Dano por Turno (DoT) que pode acumular até 5 vezes. Quanto mais acúmulos o inimigo tiver, mais dano ele toma quando chega a vez dele."
    },
    "Raio": {
        effectName: "Choque",
        desc: "Causa dano imediato e aplica dano elétrico contínuo no início de cada turno do alvo."
    },
    "Gelo": {
        effectName: "Congelamento",
        desc: "Impede o inimigo de agir no turno dele. Quando o congelamento se rompe na vez do alvo, ele sofre dano extra de gelo e perde parte do avanço da sua próxima ação."
    },
    "Físico": {
        effectName: "Sangramento",
        desc: "Aplica um DoT baseado na Vida Máxima do inimigo."
    },
    "Luz": {
        effectName: "Ofuscamento",
        desc: "Ofusca a visão do alvo com um clarão intenso, reduzindo drasticamente a precisão de seus ataques e dificultando que ele acerte ações no campo de batalha."
    },
    "Vazio": {
        effectName: "Anulação",
        desc: "Dissipa escudos, buffs e efeitos mágicos ativos do alvo, além de ignorar parte de sua defesa passiva."
    }
};

window.skillsConfig = {
    vigor: ["Atletismo", "Fortitude", "Luta"],
    destreza: ["Acrobacia", "Furtividade", "Iniciativa", "Ladinagem", "Pontaria", "Reflexos"],
    mente: ["Atualidades", "Conjuração", "Medicina", "Misticismo", "Ofícios", "Percepção"],
    determinacao: ["Diplomacia", "Enganação", "Intimidação", "Intuição", "Sobrevivência", "Vontade"]
};

window.attrLabels = {
    vigor: "Vigor",
    destreza: "Destreza",
    mente: "Mente",
    determinacao: "Determinação"
};
