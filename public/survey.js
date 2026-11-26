export const VERSION = '1.0';
export const normalizeCrm = value => typeof value === 'string' && /^\d{1,10}$/.test(value.trim())
  ? value.trim().replace(/^0+/, '') : '';

const quality = ['Muito ruim', 'Ruim', 'Regular', 'Boa', 'Muito boa'];
const agreement = ['Discordo totalmente', 'Discordo', 'Nem concordo nem discordo', 'Concordo', 'Concordo totalmente'];
const knowledge = ['Não conheço', 'Conheço pouco', 'Conheço em parte', 'Conheço bem', 'Conheço muito bem'];
const chance = ['Muito baixo', 'Baixo', 'Moderado', 'Alto', 'Muito alto'];
const frequency = ['Nunca', 'Uma vez', 'Duas vezes', 'Três vezes ou mais'];
const channels = ['WhatsApp', 'E-mail', 'Site ou área do cooperado', 'Telefone', 'Atendimento presencial', 'Outro canal'];
const scale = (id, title, options, extra = 'Não sei avaliar') => ({ id, title, type: 'scale', options, extra });
const single = (id, title, options) => ({ id, title, type: 'single', options });
const multi = (id, title, options, exclusive) => ({ id, title, type: 'multi', options, exclusive });
const open = (id, title) => ({ id, title, type: 'text' });

export const sections = [
  { name: 'Perfil e serviços', intro: 'Queremos entender o que você conhece sobre a atuação da cooperativa.', questions: [
    single('tenure', 'Há quanto tempo você faz parte da Rajacoop?', ['Menos de 1 ano', 'De 1 a 5 anos', 'De 6 a 10 anos', 'Mais de 10 anos', 'Prefiro não informar']),
    scale('billing', 'Quanto você conhece sobre o trabalho de cobrança de honorários?', knowledge, null),
    scale('tracking', 'Quanto você conhece sobre o acompanhamento de contas e honorários?', knowledge, null),
    scale('negotiation', 'Quanto você conhece sobre as negociações com operadoras de saúde?', knowledge, null),
    scale('representation', 'Quanto você conhece sobre a representação dos interesses profissionais dos cooperados?', knowledge, null)
  ] },
  { name: 'Relacionamento', intro: 'Conte como tem sido sua experiência com a Rajacoop.', questions: [
    scale('satisfaction', 'De modo geral, qual é seu nível de satisfação com a Rajacoop?', ['Muito insatisfeito', 'Insatisfeito', 'Neutro', 'Satisfeito', 'Muito satisfeito']),
    scale('value', 'Qual é o valor que a atuação da Rajacoop tem para sua prática profissional?', ['Nenhum', 'Baixo', 'Moderado', 'Alto', 'Muito alto']),
    scale('trust', 'Qual é seu nível de confiança na atuação da gestão da Rajacoop?', ['Nenhuma confiança', 'Baixa confiança', 'Confiança moderada', 'Alta confiança', 'Muito alta confiança']),
    scale('influence', 'Minhas contribuições podem influenciar decisões da cooperativa.', agreement),
    scale('belonging', 'Sinto que faço parte das decisões e da vida institucional da cooperativa.', agreement)
  ] },
  { name: 'Comunicação e escuta', intro: 'Ajude a identificar os canais e conteúdos que funcionam para você.', questions: [
    scale('clarity', 'Como você avalia a clareza dos comunicados da Rajacoop?', quality, 'Não recebo ou não acompanho'),
    scale('transparency', 'Como você avalia a transparência sobre as decisões e os resultados da Rajacoop?', quality),
    multi('received', 'Por quais canais você recebeu informações da Rajacoop nos últimos 3 meses?', [...channels, 'Não recebi ou não me lembro'], 6),
    single('preferred', 'Qual canal você prefere para receber informações institucionais?', [...channels, 'Sem preferência']),
    scale('feedback', 'Como você avalia o retorno quando envia dúvidas ou sugestões à Rajacoop?', quality, 'Nunca entrei em contato')
  ] },
  { name: 'Participação', intro: 'Responda sobre os últimos 12 meses e sobre como você gostaria de participar.', questions: [
    single('assembly', 'De quantas assembleias da Rajacoop você participou nos últimos 12 meses?', [...frequency, 'Não me lembro']),
    single('vote', 'Em quantas votações da Rajacoop você participou nos últimos 12 meses?', [...frequency, 'Não me lembro']),
    single('meetings', 'De quantas reuniões ou outras atividades institucionais você participou nos últimos 12 meses?', [...frequency, 'Não me lembro']),
    scale('interest', 'Qual é seu interesse em participar das próximas atividades da Rajacoop?', chance, 'Ainda não sei'),
    multi('barriers', 'O que dificultou sua participação nos últimos 12 meses?', ['Horários incompatíveis', 'Falta de tempo', 'Avisos com pouca antecedência', 'Pautas pouco relevantes para mim', 'Formato ou local das atividades', 'Dificuldade de acesso às informações', 'Dúvida se minha participação faz diferença', 'Outro motivo', 'Não tive dificuldades'], 8),
    single('format', 'Qual formato favoreceria sua participação?', ['Presencial', 'On-line ao vivo', 'Híbrido', 'Contribuição assíncrona, quando possível', 'Sem preferência', 'Não tenho interesse no momento']),
    single('availability', 'Qual período é mais viável para você participar?', ['Manhã', 'Horário de almoço', 'Tarde', 'Noite', 'Depende da escala', 'Sem disponibilidade no momento'])
  ] },
  { name: 'Prioridades', intro: 'Sua sugestão ajuda a orientar as próximas ações da cooperativa.', questions: [
    single('priority', 'Qual iniciativa você priorizaria?', ['Canal para dúvidas e sugestões com retorno', 'Comunicados mais claros e regulares', 'Explicação dos serviços e das negociações', 'Encontros de diálogo com a gestão', 'Facilitar participação em reuniões e assembleias', 'Outra iniciativa', 'Sem preferência']),
    open('suggestion', 'Que mudança concreta melhoraria sua relação com a Rajacoop?'),
    open('positive', 'Que prática atual da Rajacoop você gostaria que fosse mantida?')
  ] }
];
export const questions = sections.flatMap(section => section.questions);

export const themes = [
  'Tempo e horários', 'Comunicação e transparência', 'Conhecimento dos serviços',
  'Retorno às manifestações', 'Formato das atividades', 'Participação nas decisões',
  'Honorários e operadoras', 'Representação institucional', 'Outros temas'
];

export const indicators = [
  { id: 'assembly', name: 'Presença em assembleia', numerator: 'Presentes', denominator: 'Elegíveis' },
  { id: 'vote', name: 'Participação em votação', numerator: 'Votantes', denominator: 'Elegíveis' },
  { id: 'meetings', name: 'Presença em reunião', numerator: 'Presentes', denominator: 'Convidados' },
  { id: 'communication', name: 'Regularidade da comunicação', numerator: 'Comunicados enviados', denominator: 'Comunicados previstos' },
  { id: 'listening', name: 'Adesão ao canal de escuta', numerator: 'Cooperados que utilizaram', denominator: 'Cooperados elegíveis' },
  { id: 'feedback', name: 'Tratamento no prazo', numerator: 'Manifestações tratadas no prazo', denominator: 'Manifestações recebidas' }
];

export function validateAnswer(question, value) {
  const limit = question.options?.length + (question.extra ? 1 : 0);
  const validOption = option => Number.isInteger(option) && option >= 0 && option < limit;
  if (question.type === 'text') return typeof value === 'string' && value.length <= 1000;
  if (question.type !== 'multi') return validOption(value);
  return Array.isArray(value) && value.length > 0 && value.length <= limit &&
    new Set(value).size === value.length && value.every(validOption) &&
    (!value.includes(question.exclusive) || value.length === 1);
}
