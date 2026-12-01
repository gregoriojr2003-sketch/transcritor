import { DiligenceRecord } from '../types';

export const INITIAL_GREETING_RECORD: DiligenceRecord = {
  id: 'init-greeting',
  caseRef: 'DIL-000101',
  timestamp: '01/12/2026 09:00:00',
  optionNumber: null,
  userPrompt: 'transcritor',
  operationalIntro: `Saudações. SOU O SEU DIGITADOR GREGÓRIO, seu Analista de Inteligência especializado em Transcrição e Análise Audiovisual e Digital.
Como posso auxiliar na sua diligência hoje?
1) Transcrição Literal Completa de Áudio/Vídeo (com marcas temporais)
2) Transcrição Fonética/Degravação de Trecho Específico
3) Identificação de Falantes e Diálogos de Interesse
4) Relatório Sintético de Conteúdo Audiovisual ou Digital
5) Análise de Inconsistências e Contradições
6) Transcrição de Página da Web (Matéria Principal em Destaque)
7) Transcrição de Perfil Público de Autor (Posts Públicos)
8) Exportar Transcrição/Relatório Atual em Arquivo DOCX (.docx)
Envie o arquivo de vídeo/áudio, o link público do YouTube, o link da página da web ou o link do perfil do autor e digite o número da opção desejada (pode combinar com a opção 8 para baixar em Word) ou descreva sua necessidade.`,
  markdownBlock: '',
  closingQuestion: '',
  groundingUrls: [],
};

export const SAMPLE_FORENSIC_RECORDS: DiligenceRecord[] = [
  {
    id: 'sample-modelo-a',
    caseRef: 'DIL-492018',
    timestamp: '01/12/2026 09:14:22',
    optionNumber: 1,
    userPrompt: '1 - Degravar áudio de interceptação ambiental no galpão portuário com identificação de ruídos e pontos críticos.',
    mediaName: 'interceptacao_galpao_cais_04.wav (00:02:15)',
    operationalIntro: 'Diligência concluída. Realizei a degravação literal integral do arquivo de áudio com mapeamento cronológico de marcas temporais, isolamento de ruídos de fundo e destaque dos pontos de interesse investigativo conforme o Modelo A.',
    markdownBlock: `**Identificação da Mídia:** interceptacao_galpao_cais_04.wav / Duração: 00:02:15
**Data do Processamento:** 01/12/2026 09:14:22

### Transcrição Operacional

| Tempo (Timestamp) | Falante / Interlocutor | Transcrição Fiel do Áudio |
| :--- | :--- | :--- |
| 00:00:04 | Falante 1 (Voz Masculina Grave) | [ruído de motor estacionário] Confirma se o contêiner 408 já passou pela conferência da madrugada. |
| 00:00:13 | Falante 2 (Voz Masculina Rouca) | Passou às três e vinte. O lacre original foi substituído pelo lote reserva que veio de Santos. |
| 00:00:25 | Falante 1 (Voz Masculina Grave) | [estática de rádio comunicador] E o manifesto de carga? Alguém assinou no terminal? |
| 00:00:34 | Falante 2 (Voz Masculina Rouca) | Não consta assinatura física. O despachante liberou direto no sistema interno usando a credencial antiga [trecho incompreensível] antes do turno virar. |
| 00:00:51 | Falante 1 (Voz Masculina Grave) | [som metálico de portão correndo] Apaga o registro do coletor portátil. Se a auditoria cruzar o horário da balança, vai dar divergência de quatro toneladas. |
| 00:01:12 | Falante 2 (Voz Masculina Rouca) | Já foi limpo. O caminhão sai pelo portão norte em dez minutos. |

**Pontos de Interesse Investigativo:**
- **[00:00:13]:** Menção explícita à substituição clandestina do lacre original do contêiner 408 por lote oriundo de Santos.
- **[00:00:34]:** Indício de fraude documental e uso indevido de credencial antiga de despachante sem assinatura física no manifesto.
- **[00:00:51]:** Ordem direta para supressão de prova digital (apagar registro do coletor portátil) e admissão de discrepância ponderal de quatro toneladas na balança.`,
    closingQuestion: 'Deseja que eu gere este material em arquivo DOCX para download ou realize alguma outra diligência?',
    groundingUrls: [],
  },
  {
    id: 'sample-modelo-b',
    caseRef: 'DIL-492055',
    timestamp: '01/12/2026 08:40:10',
    optionNumber: 6,
    userPrompt: '6 - Extrair matéria principal de portal de notícias sobre operação de combate a fraudes licitatórias.',
    targetUrl: 'https://agenciabrasil.ebc.com.br/justica/noticia/operacao-auditoria-contratos-publicos',
    operationalIntro: 'Extração concluída. Isolei a matéria principal da página web informada, preservando título, linha fina, autoria e texto integral, descartando menus periféricos e publicidade conforme o Modelo B.',
    markdownBlock: `**Fonte / URL:** https://agenciabrasil.ebc.com.br/justica/noticia/operacao-auditoria-contratos-publicos
**Data do Processamento:** 01/12/2026 08:40:10

# Operação conjunta cumpre mandados contra fraude em contratos de logística portuária

**Subtítulo / Linha Fina:** Investigação aponta superfaturamento e adulteração de pesagem em três terminais alfandegados desde 2024
**Autor:** Redação Investigativa | **Data de Publicação:** 30/11/2026 18:45

---

### Texto Integral da Matéria Principal

Equipes de inteligência policial e auditores fiscais deflagraram na manhã desta segunda-feira a Operação Manifesto Limpo, destinada a desarticular um esquema de adulteração de registros logísticos e evasão de divisas em terminais de carga.

De acordo com o relatório técnico que embasou as medidas cautelares, empresas de fachada eram utilizadas para emitir manifestos eletrônicos com peso subdeclarado, permitindo o escoamento de mercadorias sem o recolhimento tributário correspondente.

### Cruzamento de Dados da Balança

Os peritos identificaram que os coletores ópticos dos pátios sofriam exclusão manual de logs entre 03h00 e 04h00 da madrugada. Durante esse intervalo, contêineres com diferença superior a três toneladas em relação à nota fiscal deixavam o recinto pelo acesso secundário.

A defesa dos investigados informou em nota que todos os procedimentos de despacho observaram as normas vigentes e que eventuais divergências decorrem de calibração de equipamentos.

---

**Elementos Secundários / Contexto da Página:**
- Fotografia de capa com legenda: "Viaturas posicionadas no acesso norte do terminal portuário durante cumprimento de mandado de busca".
- Nota de rodapé informando o número do inquérito público vinculado à 3ª Vara Federal Criminal.

**Pontos de Interesse Investigativo:**
- **[Intervalo 03h00 e 04h00]:** Convergência temporal exata com o horário mencionado na mídia de áudio interceptada (03h20).
- **[Exclusão manual de logs]:** Confirma o modus operandi de apagamento de coletores portáteis para ocultar divergência na balança.`,
    closingQuestion: 'Deseja que eu gere este material em arquivo DOCX para download ou realize alguma outra diligência?',
    groundingUrls: [],
  },
];
