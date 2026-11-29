import type { OracleTemplate } from '../../types/oracle';
import { createBlankOracleTemplate } from './blankTemplate';
import meleeBody from './presets/convergencia/melee.md?raw';
import agilityBody from './presets/convergencia/agility.md?raw';
import egoBody from './presets/convergencia/ego.md?raw';
import logicBody from './presets/convergencia/logic.md?raw';
import vigilanceBody from './presets/convergencia/vigilance.md?raw';

export interface OraclePresetDefinition {
  id: string;
  name: string;
  rpgSystem: string;
  badge: string;
  description: string;
  sheetCount: number;
  questionCount: number;
  wordCount: number;
  build: (campaignIds?: string[] | 'global') => OracleTemplate;
}

export function createConvergenciaOracleTemplate(
  campaignIds: string[] | 'global' = 'global',
): OracleTemplate {
  const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: `convergencia-${uid}`,
    name: 'Convergência Macabra — Protocolo de Despertar',
    rpgSystem: 'Marvel Multiverse RPG (Rank 4 — d616)',
    description:
      'Modelo oficial da campanha Convergência Macabra: 5 fichas Rank 4 (Melee, Agility, Ego, Logic, Vigilance), 3 perguntas cegas com pesos primário/secundário/terciário de 4 casas decimais e 15 palavras em ordem posicional.',
    campaignIds,
    codePrefix: 'CVG',
    sharedDocument: null,
    scoringRules: {
      questionPrimaryPoints: 2.35,
      questionSecondaryPoints: 0.85,
      wordMatchPoints: 1.0,
      wordPairSyncBonus: 0,
      requiredWordCount: 5,
      specificityBonus: 0,
      coherenceBonus: 0,
      normalizeScores: false,
      unexpectedThreshold: 2.0,
      wordPositionWeights: [1.16, 1.08, 1.04, 1.02, 1.01],
      wordCountBonuses: {
        '2': 0.25,
        '3': 0.75,
      },
    },
    intakeFields: [
      {
        id: 'playerName',
        label: 'Seu Nome (Jogador)',
        type: 'text',
        required: true,
        placeholder: 'Seu nome',
        maxLength: 80,
      },
      {
        id: 'civilName',
        label: 'Nome Civil do Personagem',
        type: 'text',
        required: true,
        placeholder: 'Nome antes dos poderes',
        maxLength: 80,
      },
      {
        id: 'civilAge',
        label: 'Idade',
        type: 'text',
        required: false,
        placeholder: 'Ex.: 24',
        maxLength: 24,
      },
      {
        id: 'civilOccupation',
        label: 'Ocupação Civil',
        type: 'text',
        required: false,
        placeholder: 'Ex.: Lutador, Jornalista, Cientista...',
        maxLength: 100,
      },
      {
        id: 'visualAppearance',
        label: 'Aparência Visual (Pessoa Normal)',
        type: 'textarea',
        required: false,
        placeholder: 'Descreva seu personagem ainda sem poderes...',
        maxLength: 600,
      },
      {
        id: 'prePowerHistory',
        label: 'Histórico Pré-Poderes',
        type: 'textarea',
        required: false,
        placeholder: 'Resumo do passado e personalidade...',
        maxLength: 1000,
      },
    ],
    sheets: [
      {
        id: 'melee',
        name: 'Lutador Peso-Pesado (Boxe & Super-Força)',
        origin: 'Mutante (Gene-X)',
        subtitle: 'Jogador 01 — Mutante (Melee)',
        summary: 'Especialista em impacto corpo a corpo extremo, alta resistência física (Health 150, DR 3) e artes marciais.',
        revealNarrative:
          'A descarga do Gene-X enrijece cada fibra muscular. Seu corpo responde ao impacto como aço temperado.',
        unexpectedNarrative:
          'O despertar não seguiu o padrão esperado: a mutação rompeu sob pressão extrema, canalizando força bruta inesperada.',
        themeColor: '#E62429',
        contentFormat: 'markdown',
        body: meleeBody,
        attachment: null,
        useSharedDocument: false,
        sharedPageRange: '',
        attributes: [
          { id: 'melee', label: 'Melee', value: '7', note: 'Def 17 · Foco Principal (+10 não-combate)' },
          { id: 'agility', label: 'Agility', value: '2', note: 'Def 12' },
          { id: 'resilience', label: 'Resilience', value: '5', note: 'Def 15 · Tanque Físico' },
          { id: 'vigilance', label: 'Vigilance', value: '3', note: 'Def 13' },
          { id: 'ego', label: 'Ego', value: '2', note: 'Def 12' },
          { id: 'logic', label: 'Logic', value: '1', note: 'Def 11' },
        ],
        derivedStats: [
          { id: 'rank', label: 'Rank', value: '4' },
          { id: 'health', label: 'Health', value: '150 (DR 3)' },
          { id: 'focus', label: 'Focus', value: '120' },
          { id: 'karma', label: 'Karma', value: '4' },
          { id: 'initiative', label: 'Iniciativa', value: '+3' },
          { id: 'dmg_mult', label: 'Dano Melee', value: '×7' },
        ],
        traits: [
          { name: 'Combat Reflexes', description: 'Concede 1 reação extra por turno.' },
          { name: 'Battle Ready', description: 'Soma +30 ao Focus máximo.' },
          { name: 'Determination', description: 'Não sofre trouble em testes quando desmoralizado.' },
          { name: 'Fearless', description: 'Resistência contra efeitos de medo e intimidação.' },
        ],
        abilities: [
          { id: 'melee_basic', name: 'Basic (6 poderes)', category: 'Power Set', cost: 'Passivo', description: 'Mighty 1–3, Sturdy 1–3.' },
          { id: 'melee_ss', name: 'Super-Strength (7 poderes)', category: 'Power Set', cost: 'Variável', description: 'Clobber, Smash, Crushing Grip, Ground-Shaking Stomp, Immovable, Jump 1, Quick Toss.' },
          { id: 'melee_ma', name: 'Martial Arts (5 poderes)', category: 'Power Set', cost: 'Variável', description: 'Attack Stance, Defense Stance, Counterstrike Technique, Fast Strikes, Banging Heads.' },
        ],
        flavorFields: [
          {
            id: 'mutation_visual',
            label: 'Manifestação visual da mutação',
            placeholder: 'Densidade muscular, pele reforçada ou força oculta...',
          },
          {
            id: 'fighting_style',
            label: 'Estilo visual de guarda e golpes',
            placeholder: 'Boxe clássico, briga de rua, artes marciais...',
          },
        ],
      },
      {
        id: 'agility',
        name: 'Atirador Acrobata & Teleportador Não Letal',
        origin: 'Mutante (Gene-X)',
        subtitle: 'Jogador 02 — Mutante (Agility — Tiro)',
        summary: 'Mobilidade espacial instantânea combinada com precisão balística não letal e controle de ângulo.',
        revealNarrative:
          'O espaço entre dois pontos colapsa em um piscar de olhos. Cada disparo encontra a linha exata antes que o alvo reaja.',
        unexpectedNarrative:
          'Um salto espacial involuntário durante a crise revelou sua mutação: o corpo encontrou a saída antes da mente.',
        themeColor: '#3B82F6',
        contentFormat: 'markdown',
        body: agilityBody,
        attachment: null,
        useSharedDocument: false,
        sharedPageRange: '',
        attributes: [
          { id: 'melee', label: 'Melee', value: '2', note: 'Def 12' },
          { id: 'agility', label: 'Agility', value: '7', note: 'Def 17 · Foco Principal' },
          { id: 'resilience', label: 'Resilience', value: '3', note: 'Def 13' },
          { id: 'vigilance', label: 'Vigilance', value: '4', note: 'Def 14' },
          { id: 'ego', label: 'Ego', value: '2', note: 'Def 12' },
          { id: 'logic', label: 'Logic', value: '2', note: 'Def 12' },
        ],
        derivedStats: [
          { id: 'rank', label: 'Rank', value: '4' },
          { id: 'health', label: 'Health', value: '90 (DR 0)' },
          { id: 'focus', label: 'Focus', value: '150' },
          { id: 'karma', label: 'Karma', value: '4' },
          { id: 'initiative', label: 'Iniciativa', value: '+4' },
          { id: 'dmg_mult', label: 'Dano Agility', value: '×7' },
        ],
        traits: [
          { name: 'Combat Reflexes', description: 'Concede 1 reação extra por turno.' },
          { name: 'Battle Ready', description: 'Soma +30 ao Focus máximo.' },
          { name: 'Situational Awareness', description: 'Percepção tática ampliada em combate.' },
          { name: 'Connections', description: 'Rede de contatos e informantes úteis.' },
        ],
        abilities: [
          { id: 'agility_basic', name: 'Basic', category: 'Power Set', cost: 'Passivo', description: 'Accuracy 1–3 e aprimoramentos de agilidade.' },
          { id: 'agility_ranged', name: 'Ranged Weapons', category: 'Power Set', cost: 'Variável', description: 'Disparos precisos, rajadas e controle não letal.' },
          { id: 'agility_tp', name: 'Teleportation', category: 'Power Set', cost: 'Variável', description: 'Blink, reposicionamento instantâneo e evasão espacial.' },
        ],
        flavorFields: [
          {
            id: 'weapon_choice',
            label: 'Arma ou projétil não letal escolhido',
            placeholder: 'Revólver, dardos, cartas ou projétil canalizado...',
          },
          {
            id: 'teleport_visual',
            label: 'Efeito visual do teleporte',
            placeholder: 'Fumaça, faísca, distorção óptica, estalo seco...',
          },
        ],
      },
      {
        id: 'ego',
        name: 'Ilusionista & Telepata da Fumaça/Neblina',
        origin: 'Mutante (Gene-X)',
        subtitle: 'Jogador 03 — Mutante (Ego — Ilusão e Telepatia)',
        summary: 'Manipulação sensorial por fumaça/neblina, projeção telepática e controle psicológico do campo.',
        revealNarrative:
          'Uma névoa sutil se desprende dos seus passos. As vozes na sala ficam nítidas antes mesmo de serem pronunciadas.',
        unexpectedNarrative:
          'No instante de maior tensão, o ar ao redor turvou e a mente alheia se abriu sem aviso.',
        themeColor: '#A855F7',
        contentFormat: 'markdown',
        body: egoBody,
        attachment: null,
        useSharedDocument: false,
        sharedPageRange: '',
        attributes: [
          { id: 'melee', label: 'Melee', value: '1', note: 'Def 11' },
          { id: 'agility', label: 'Agility', value: '3', note: 'Def 13' },
          { id: 'resilience', label: 'Resilience', value: '3', note: 'Def 13' },
          { id: 'vigilance', label: 'Vigilance', value: '4', note: 'Def 14' },
          { id: 'ego', label: 'Ego', value: '7', note: 'Def 17 · Foco Principal' },
          { id: 'logic', label: 'Logic', value: '2', note: 'Def 12' },
        ],
        derivedStats: [
          { id: 'rank', label: 'Rank', value: '4' },
          { id: 'health', label: 'Health', value: '90 (DR 0)' },
          { id: 'focus', label: 'Focus', value: '150' },
          { id: 'karma', label: 'Karma', value: '4' },
          { id: 'initiative', label: 'Iniciativa', value: '+4' },
          { id: 'dmg_mult', label: 'Dano Ego', value: '×7' },
        ],
        traits: [
          { name: 'Battle Ready', description: 'Soma +30 ao Focus máximo.' },
          { name: 'Presence', description: 'Autoridade e magnetismo pessoal em interações.' },
          { name: 'Beguiling', description: 'Facilidade para persuadir e envolver interlocutores.' },
          { name: 'Determination', description: 'Não sofre trouble em testes quando desmoralizado.' },
        ],
        abilities: [
          { id: 'ego_basic', name: 'Basic', category: 'Power Set', cost: 'Passivo', description: 'Discipline 1–3 e suporte de Ego.' },
          { id: 'ego_illusion', name: 'Illusion', category: 'Power Set', cost: 'Variável', description: 'Projeções sensoriais em fumaça e neblina.' },
          { id: 'ego_telepathy', name: 'Telepathy', category: 'Power Set', cost: 'Variável', description: 'Vínculo telepático, leitura superficial e ataques psíquicos.' },
        ],
        flavorFields: [
          {
            id: 'mist_visual',
            label: 'Cor e luminosidade da fumaça/neblina',
            placeholder: 'Escura ou brilhante; sombras densas ou luminosas...',
          },
          {
            id: 'telepathy_scent',
            label: 'Assinatura olfativa/aroma que conduz a telepatia',
            placeholder: 'Ozônio, chuva, incenso, café queimado...',
          },
        ],
      },
      {
        id: 'logic',
        name: 'Estrategista Hiper-Cognitivo & Telecinético',
        origin: 'Genética Alterada (Mutate / Sonho Misterioso)',
        subtitle: 'Jogador 04 — Genética Alterada (Logic — Tática e Telecinese)',
        summary: 'Coordenação tática de equipe, memória eidética e manipulação telecinética de precisão.',
        revealNarrative:
          'Os vetores da cena se organizam como um tabuleiro tridimensional. O objeto mais próximo levita ao comando silencioso.',
        unexpectedNarrative:
          'Um fragmento do sonho recorrente se sobrepôs à realidade física e alterou a gravidade ao seu redor.',
        themeColor: '#06B6D4',
        contentFormat: 'markdown',
        body: logicBody,
        attachment: null,
        useSharedDocument: false,
        sharedPageRange: '',
        attributes: [
          { id: 'melee', label: 'Melee', value: '1', note: 'Def 11' },
          { id: 'agility', label: 'Agility', value: '3', note: 'Def 13' },
          { id: 'resilience', label: 'Resilience', value: '3', note: 'Def 13' },
          { id: 'vigilance', label: 'Vigilance', value: '4', note: 'Def 14' },
          { id: 'ego', label: 'Ego', value: '2', note: 'Def 12' },
          { id: 'logic', label: 'Logic', value: '7', note: 'Def 17 · Foco Principal' },
        ],
        derivedStats: [
          { id: 'rank', label: 'Rank', value: '4' },
          { id: 'health', label: 'Health', value: '90 (DR 0)' },
          { id: 'focus', label: 'Focus', value: '150' },
          { id: 'karma', label: 'Karma', value: '4' },
          { id: 'initiative', label: 'Iniciativa', value: '+4' },
          { id: 'dmg_mult', label: 'Dano Logic', value: '×7' },
        ],
        traits: [
          { name: 'Weird', description: 'Origem anômala ligada a evento inexplicado.' },
          { name: 'Eidetic Memory', description: 'Memória fotográfica para padrões e dados.' },
          { name: 'Inventor', description: 'Capacidade de projetar e improvisar soluções técnicas.' },
          { name: 'Scientific Expertise', description: 'Vantagem em análises científicas e investigativas.' },
          { name: 'Battle Ready', description: 'Soma +30 ao Focus máximo.' },
        ],
        abilities: [
          { id: 'logic_basic', name: 'Basic', category: 'Power Set', cost: 'Passivo', description: 'Brilliance 1–3 e aprimoramentos de Logic.' },
          { id: 'logic_tactics', name: 'Tactics', category: 'Power Set', cost: 'Variável', description: 'Coordenação de aliados, comando e suporte tático.' },
          { id: 'logic_tk', name: 'Telekinesis', category: 'Power Set', cost: 'Variável', description: 'Manipulação telecinética, barreiras e arremessos.' },
        ],
        flavorFields: [
          {
            id: 'mysterious_dream',
            label: 'Detalhes do Sonho Misterioso',
            placeholder: 'Abdução, entidade cósmica, sinal geométrico ou outro evento...',
          },
          {
            id: 'tk_visual',
            label: 'Manifestação visual da telecinese',
            placeholder: 'Distorção transparente, linhas ciano, vibração no ar...',
          },
        ],
      },
      {
        id: 'vigilance',
        name: 'Escalador de Reflexos Puros & Sentidos Hiper-Aguçados',
        origin: 'Genética Alterada (Mutate / Bio-Enhanced)',
        subtitle: 'Jogador 05 — Genética Alterada (Vigilance — Sentidos e Reflexos)',
        summary: 'Iniciativa +7, Focus 240, sexto sentido de perigo iminente, escalada e reflexos bio-físicos.',
        revealNarrative:
          'O pulso dispara sem pânico: o som do ambiente se separa em camadas e seus reflexos antecipam o golpe antes do movimento.',
        unexpectedNarrative:
          'Seu sistema nervoso entrou em sobrecarga seletiva — o perigo foi sentido antes que qualquer câmera registrasse.',
        themeColor: '#10B981',
        contentFormat: 'markdown',
        body: vigilanceBody,
        attachment: null,
        useSharedDocument: false,
        sharedPageRange: '',
        attributes: [
          { id: 'melee', label: 'Melee', value: '2', note: 'Def 12' },
          { id: 'agility', label: 'Agility', value: '4', note: 'Def 14' },
          { id: 'resilience', label: 'Resilience', value: '3', note: 'Def 13' },
          { id: 'vigilance', label: 'Vigilance', value: '7', note: 'Def 17 · Foco Principal' },
          { id: 'ego', label: 'Ego', value: '2', note: 'Def 12' },
          { id: 'logic', label: 'Logic', value: '2', note: 'Def 12' },
        ],
        derivedStats: [
          { id: 'rank', label: 'Rank', value: '4' },
          { id: 'health', label: 'Health', value: '90 (DR 0)' },
          { id: 'focus', label: 'Focus', value: '240' },
          { id: 'karma', label: 'Karma', value: '4' },
          { id: 'initiative', label: 'Iniciativa', value: '+7' },
          { id: 'dmg_mult', label: 'Dano Agility', value: '×5' },
        ],
        traits: [
          { name: 'Weird', description: 'Alteração bio-neural de origem singular.' },
          { name: 'Combat Reflexes', description: 'Concede 1 reação extra por turno.' },
          { name: 'Situational Awareness', description: 'Percepção imediata de emboscadas e detalhes.' },
          { name: 'Battle Ready', description: 'Soma +30 ao Focus máximo.' },
          { name: 'Determination', description: 'Não sofre trouble em testes quando desmoralizado.' },
        ],
        abilities: [
          { id: 'vig_basic', name: 'Basic', category: 'Power Set', cost: 'Passivo', description: 'Aprimoramentos sensoriais e de reação.' },
          { id: 'vig_sixth', name: 'Sixth Sense', category: 'Power Set', cost: 'Variável', description: 'Presságio de perigo, leitura de ameaça e antecipação.' },
          { id: 'vig_bio', name: 'Reflexos Bio-Físicos', category: 'Power Set', cost: 'Variável', description: 'Escalada em superfícies, esquiva acrobática e descarga bio-neural.' },
        ],
        flavorFields: [
          {
            id: 'bio_event',
            label: 'Evento da alteração genética que acelerou o sistema nervoso',
            placeholder: 'Experimento, acidente biológico, exposição anômala...',
          },
          {
            id: 'adhesion_visual',
            label: 'Aparência da aderência em superfícies e descarga bio-neural',
            placeholder: 'Micro-estática, aderência silenciosa, pulso bioelétrico...',
          },
        ],
      },
    ],
    questions: [
      {
        id: 'q1',
        prompt:
          'Falta energia no prédio ou na rua à noite e você está com amigos ou vizinhos. O que essa pessoa faz primeiro?',
        weight: 1,
        options: [
          {
            id: 'q1_melee',
            text: 'Abre o portão pesado da garagem no braço, carrega as compras ou ajuda alguém a subir as escadas.',
            primary: 'melee',
            secondary: 'vigilance',
            weights: { melee: 2.35, vigilance: 0.85, ego: 0.3125 },
          },
          {
            id: 'q1_agility',
            text: 'Desce rápido para pegar velas, busca lanterna no carro e dá uma volta na rua para ver se a luz caiu no quarteirão inteiro.',
            primary: 'agility',
            secondary: 'logic',
            weights: { agility: 2.35, logic: 0.85, vigilance: 0.3125 },
          },
          {
            id: 'q1_ego',
            text: 'Puxa conversa no corredor para acalmar quem ficou nervoso e mantém o clima leve até a energia voltar.',
            primary: 'ego',
            secondary: 'agility',
            weights: { ego: 2.35, agility: 0.85, logic: 0.3125 },
          },
          {
            id: 'q1_logic',
            text: 'Vai direto olhar o quadro de disjuntores, checa o aplicativo da companhia elétrica e organiza quem tem bateria no celular.',
            primary: 'logic',
            secondary: 'ego',
            weights: { logic: 2.35, ego: 0.85, agility: 0.3125 },
          },
          {
            id: 'q1_vigilance',
            text: 'Já tinha deixado uma lanterna carregada num lugar fácil e percebe logo pelo movimento do corredor quem precisa de ajuda.',
            primary: 'vigilance',
            secondary: 'melee',
            weights: { vigilance: 2.35, melee: 0.85, agility: 0.3125 },
          },
        ],
      },
      {
        id: 'q2',
        prompt:
          'No trabalho, na faculdade ou na rotina da semana, pelo que os conhecidos mais reconhecem essa pessoa?',
        weight: 1,
        options: [
          {
            id: 'q2_melee',
            text: 'Por ter disposição física, gostar de academia, esporte de contato ou nunca fugir de serviço pesado.',
            primary: 'melee',
            secondary: 'vigilance',
            weights: { melee: 2.15, vigilance: 0.65, agility: 0.1875 },
          },
          {
            id: 'q2_agility',
            text: 'Por ter ótimo reflexo no trânsito, mandar bem em jogos de mira ou resolver tarefas manuais com rapidez.',
            primary: 'agility',
            secondary: 'vigilance',
            weights: { agility: 2.15, vigilance: 0.65, ego: 0.1875 },
          },
          {
            id: 'q2_ego',
            text: 'Por saber conversar com qualquer pessoa, convencer os outros com facilidade e guardar bem os próprios assuntos.',
            primary: 'ego',
            secondary: 'logic',
            weights: { ego: 2.15, logic: 0.65, vigilance: 0.1875 },
          },
          {
            id: 'q2_logic',
            text: 'Por ser organizada, resolver problemas técnicos, montar coisas ou pesquisar assuntos difíceis até entender tudo.',
            primary: 'logic',
            secondary: 'ego',
            weights: { logic: 2.15, ego: 0.65, melee: 0.1875 },
          },
          {
            id: 'q2_vigilance',
            text: 'Por reparar em detalhes que passam batido pelos outros, lembrar de fisionomias e notar rápido quando alguém está diferente.',
            primary: 'vigilance',
            secondary: 'logic',
            weights: { vigilance: 2.15, logic: 0.65, melee: 0.1875 },
          },
        ],
      },
      {
        id: 'q3',
        prompt:
          'Num churrasco ou encontro de amigos em que nada foi planejado direito, qual papel acaba caindo no colo dela?',
        weight: 1,
        options: [
          {
            id: 'q3_melee',
            text: 'Carregar o cooler cheio, mexer na churrasqueira ou resolver o que precisa de força física.',
            primary: 'melee',
            secondary: 'ego',
            weights: { melee: 1.95, ego: 0.45, vigilance: 0.125 },
          },
          {
            id: 'q3_agility',
            text: 'Sair de última hora para buscar gelo e bebida antes que o mercado feche.',
            primary: 'agility',
            secondary: 'melee',
            weights: { agility: 1.95, melee: 0.45, logic: 0.125 },
          },
          {
            id: 'q3_ego',
            text: 'Receber o pessoal, quebrar o gelo entre quem não se conhece e animar a mesa.',
            primary: 'ego',
            secondary: 'agility',
            weights: { ego: 1.95, agility: 0.45, vigilance: 0.125 },
          },
          {
            id: 'q3_logic',
            text: 'Fazer a lista do que falta, dividir a conta no final e organizar os horários.',
            primary: 'logic',
            secondary: 'vigilance',
            weights: { logic: 1.95, vigilance: 0.45, ego: 0.125 },
          },
          {
            id: 'q3_vigilance',
            text: 'Lembrar onde cada um deixou a chave ou o celular, ver quando a comida está passando do ponto e notar quem está sem copo.',
            primary: 'vigilance',
            secondary: 'agility',
            weights: { vigilance: 1.95, agility: 0.45, logic: 0.125 },
          },
        ],
      },
    ],
    syncWords: [
      // Melee (3)
      { id: 'w_impacto', label: 'Impacto', sheetId: 'melee', weight: null },
      { id: 'w_resistencia', label: 'Resistência', sheetId: 'melee', weight: null },
      { id: 'w_firmeza', label: 'Firmeza', sheetId: 'melee', weight: null },
      // Agility (3)
      { id: 'w_precisao', label: 'Precisão', sheetId: 'agility', weight: null },
      { id: 'w_fuga', label: 'Fuga', sheetId: 'agility', weight: null },
      { id: 'w_reflexo', label: 'Reflexo', sheetId: 'agility', weight: null },
      // Ego (3)
      { id: 'w_nevoa', label: 'Névoa', sheetId: 'ego', weight: null },
      { id: 'w_segredo', label: 'Segredo', sheetId: 'ego', weight: null },
      { id: 'w_sussurro', label: 'Sussurro', sheetId: 'ego', weight: null },
      // Logic (3)
      { id: 'w_sonho', label: 'Sonho', sheetId: 'logic', weight: null },
      { id: 'w_estrategia', label: 'Estratégia', sheetId: 'logic', weight: null },
      { id: 'w_controle', label: 'Controle', sheetId: 'logic', weight: null },
      // Vigilance (3)
      { id: 'w_instinto', label: 'Instinto', sheetId: 'vigilance', weight: null },
      { id: 'w_pressagio', label: 'Presságio', sheetId: 'vigilance', weight: null },
      { id: 'w_alerta', label: 'Alerta', sheetId: 'vigilance', weight: null },
    ],
    copy: {
      accessPrompt: 'Informe o código individual enviado pelo Mestre para iniciar o Protocolo de Despertar.',
      intakePhaseTitle: 'Identidade Civil (Fase 1)',
      quizPhaseTitle: 'Teste Cego de Reação e Psique',
      wordsPhaseTitle: 'Sincronização de Palavras (em ordem: 1ª a 5ª)',
      waitPhaseTitle: 'Aguardando Convergência da Mesa',
      dossierPhaseTitle: 'Dossiê de Despertar Revelado',
      unexpectedBadge: 'Despertar Inesperado',
    },
  };
}

export const ORACLE_PRESET_TEMPLATES: OraclePresetDefinition[] = [
  {
    id: 'convergencia-macabra',
    name: 'Convergência Macabra',
    rpgSystem: 'Marvel Multiverse RPG (Rank 4 — d616)',
    badge: 'Template Completo · 4 Casas Decimais',
    description:
      'Modelo oficial com 5 fichas Rank 4 completas em Markdown, 3 perguntas cegas (pesos primário/secundário/terciário) e 15 palavras em ordem posicional.',
    sheetCount: 5,
    questionCount: 3,
    wordCount: 15,
    build: createConvergenciaOracleTemplate,
  },
  {
    id: 'blank',
    name: 'Modelo em Branco (Do Zero)',
    rpgSystem: 'Sistema Livre',
    badge: '100% Modular',
    description:
      'Comece do zero com 2 fichas mínimas e monte livremente perguntas, pesos decimais, palavras-chave, texto simples, Markdown ou PDF.',
    sheetCount: 2,
    questionCount: 1,
    wordCount: 0,
    build: createBlankOracleTemplate,
  },
];
