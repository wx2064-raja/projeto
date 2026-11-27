# Escuta Rajacoop

Pesquisa de relacionamento e participação dos médicos cooperados da Rajacoop. Inclui diagnóstico inicial, avaliação pós-piloto e painel da equipe.

## Experimentar

Com Node.js 24 ou superior, rode `npm ci` e `npm run demo`. Abra [a pesquisa local](http://127.0.0.1:3000/) e o [painel de demonstração](http://127.0.0.1:3000/painel). Use um número fictício para testar o formulário. A demonstração usa dados fictícios em memória, aceita qualquer número de CRM formalmente válido e pode ser reiniciada com segurança.

`npm test` verifica recebimento e deduplicação concorrente, acesso restrito, alternância de etapas, consolidação, temas e plano de ação. Com `FIRESTORE_EMULATOR_HOST` apontando para um emulador ativo, a mesma suíte testa o adaptador Firestore em um projeto fictício.

## Coleta real

1. Copie `.env.example` para `.env`. Defina segredos **distintos** de pelo menos 32 caracteres em `ADMIN_KEY` e `CRM_PEPPER`. Para gerar um segredo aleatório, rode `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` uma vez por segredo. Preserve `CRM_PEPPER` durante a pesquisa, pois ele garante a deduplicação.
2. Defina `PRIVACY_CONTACT` com o contato responsável pela pesquisa. Se houver lista de cooperados, guarde-a em ambiente privado e aponte `CRM_ALLOWLIST_PATH` para um arquivo UTF-8 com um número por linha. CRM é identificação declarada e serve como chave de deduplicação por etapa. A lista restringe elegibilidade sem provar titularidade. Confirme que os números usados como chave são únicos no cadastro da Rajacoop.
3. Configure a hospedagem do servidor Node ou use o `Dockerfile`. Use HTTPS e configure `PUBLIC_ORIGIN` com a origem pública exata, sem barra final. Em contêiner, injete as variáveis pelo gerenciador de segredos da hospedagem e mantenha `HOST=0.0.0.0`. No modo SQLite, use uma única instância com disco persistente no caminho de `DB_PATH`. O GitHub guarda o código-fonte. O servidor precisa de uma hospedagem com execução Node.
4. Inicie com `npm start`. Em `/painel`, use a chave de acesso e informe o número de cooperados efetivamente convidados. A coleta começa fechada e só abre quando a equipe seleciona uma etapa. Distribua a URL pública da pesquisa depois da validação do piloto.

O CRM é convertido em um identificador derivado com HMAC e segredo do servidor. Os números originais ficam fora do banco de respostas. Mantenha acesso aos dados individuais limitado à equipe autorizada. Antes da coleta, valide o questionário e o tempo de resposta com um pequeno grupo. Defina com a Rajacoop o prazo de guarda, a rotina de backup e a remoção dos dados após esse prazo. A demonstração usa armazenamento separado da coleta real.

## Firestore

Defina `FIRESTORE_PROJECT_ID` com o ID do projeto no Firebase. Para um banco nomeado, defina também `FIRESTORE_DATABASE_ID`. Habilite um banco Firestore no modo nativo e mantenha o acesso direto de clientes a `escuta_rajacoop` bloqueado. No projeto compartilhado, revise as regras existentes antes de qualquer alteração. A aplicação usa o SDK Admin no servidor e grava sob `escuta_rajacoop/v1`. O navegador acessa somente a API da aplicação.

- Em hospedagem Google, use uma identidade de execução com acesso de leitura e gravação ao Firestore. Atribua essas permissões à identidade do servidor.
- Em desenvolvimento, use `gcloud auth application-default login` com uma conta autorizada. Para outras hospedagens, configure Application Default Credentials de forma segura. Credenciais, lista de CRM, banco local e arquivo `.env` ficam fora do GitHub.
- Sem `FIRESTORE_PROJECT_ID`, o servidor usa SQLite. Se a coleta já tiver começado nesse modo, mudar a configuração aponta o app para outro banco. A migração dos registros requer uma operação explícita.

[Configuração do SDK de servidor e das credenciais do Firestore](https://firebase.google.com/docs/firestore/quickstart-server)

### Cadastro de cooperados

Prepare um arquivo JSON privado com uma lista de registros contendo `crm`, `name` e `specialty`. Com credenciais autorizadas para o Firestore, importe com `node import-roster.mjs ID_DO_PROJETO caminho-do-cadastro.json`. Para SQLite local, aponte `CRM_ROSTER_PATH` para o arquivo. Os identificadores do cadastro aceitam o sufixo `/MG` na importação. Na tela da pesquisa são digitados apenas os números.

O servidor consulta o cadastro no início da etapa e usa o nome e a especialidade para a saudação. A confirmação de elegibilidade também é feita no envio. O cadastro fica separado das respostas e dos relatórios. Mantenha o arquivo de origem e o JSON em um local restrito e fora do GitHub.

## Hospedagem gratuita no Render

O `render.yaml` publica um único serviço Node.js do tipo Web Service no plano Free, usando o banco padrão do projeto `escuta-rajacoop`. No Render, use **New → Blueprint**, escolha `wx2064-raja/projeto` e confirme o plano **Free**. Mantenha o workspace gratuito e sem método de pagamento. O plano gratuito suspende o servidor após 15 minutos sem tráfego e o primeiro acesso pode demorar cerca de um minuto. Os dados persistem no Firestore.

1. No projeto Google Cloud, crie uma conta de serviço dedicada ao app com o papel `roles/datastore.user` no banco padrão. No Render Free, adicione o JSON da conta em **Environment → Secret Files**, com o nome `firestore-credentials.json`. Defina `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firestore-credentials.json` e aplique o novo deploy. Mantenha a chave fora do GitHub e de arquivos compartilhados.
2. Confirme que `GET /api/config` retorna HTTP 200 e que `phase` começa como `closed`. O `healthCheckPath` do Blueprint verifica apenas o processo web, pois a configuração da identidade é concluída após criar o serviço.
3. Na aba Environment, defina `PRIVACY_CONTACT` com o contato de privacidade da pesquisa. O Render gera `ADMIN_KEY` e `CRM_PEPPER` automaticamente. Acesse a chave do painel no ambiente restrito do serviço e preserve o segredo do CRM durante a coleta.
4. Para evitar cobranças de API, mantenha a integração direta com IA desativada e use o relatório JSON consolidado quando precisar analisar dados fora do app.

[Hospedagem gratuita no Render](https://render.com/docs/free) · [Arquivos secretos do Render](https://render.com/docs/configure-environment-variables#secret-files)

## Análise e ação

O questionário tem 25 perguntas em cinco blocos, com duas respostas abertas opcionais. As duas etapas usam o mesmo instrumento. O gráfico mostra frequências e percentuais por pergunta. Nos itens de seleção múltipla, as proporções podem somar mais de 100%. A taxa de resposta usa o número efetivo de convidados. Na comparação, as respostas de quem não soube avaliar ficam fora do denominador das avaliações favoráveis.

A equipe pode marcar temas nas respostas abertas e registrar dados institucionais com fonte, período, numerador e denominador. No plano de ação, registre a evidência que motivou cada iniciativa, responsável, prazo, indicador e meta quando houver linha de base. Compare etapas com atenção ao viés de não resposta e à comparabilidade dos períodos.

Exporte os agregados em CSV ou JSON. O JSON inclui o roteiro de análise para IA. Para habilitar o botão integrado, defina `OPENAI_API_KEY` e `OPENAI_MODEL` no servidor. A análise externa é acionada pela equipe e usa somente os agregados exportáveis. Revise o resultado com cooperados e gestão antes de decidir quais ações implantar.

[Referência da API OpenAI Responses](https://developers.openai.com/api/reference/resources/responses/methods/create)
