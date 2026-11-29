# Política de Privacidade do LimboOS

Versão {{version}}, em vigor desde {{effectiveDate}}.

Esta política explica quais dados pessoais o LimboOS trata, para quê, com quem eles são compartilhados e como você exerce seus direitos previstos na Lei Geral de Proteção de Dados (Lei nº 13.709/2018, LGPD). Ela completa os [Termos de Uso]({{termsUrl}}).

## 1. Controlador

O controlador dos dados é {{holder}}, responsável pelo LimboOS. O canal para assuntos de privacidade, inclusive como encarregado (DPO), é **{{contactEmail}}**.

Dentro de cada mesa, o mestre decide que conteúdo cria e que anotações faz sobre os agentes. Para o que ele mesmo escreve ou envia, o mestre atua como controlador independente e responde por esse conteúdo perante os jogadores.

## 2. Dados que tratamos

| Categoria | Exemplos | Origem |
|---|---|---|
| Conta | e-mail, nome de exibição, identificador da conta, método de login, datas de criação e último acesso | você, Google ou Apple |
| Aceites | versão dos termos e da política aceitas, data e hora do aceite, declaração de idade | você |
| Jogo | agentes, codinomes, mesas e missões de que participa, intel e conquistas liberadas, mensagens lidas, respostas do Oráculo | você e o mestre |
| Anotações do mestre | notas e rótulos que o mestre escreve sobre o seu agente | o mestre |
| Aparelho | token de notificação push, plataforma, idioma, versão do app | seu aparelho |
| Uso | telas abertas, eventos de reprodução, erros e tempo de carregamento | coletados automaticamente |
| Técnicos | endereço IP e registros de acesso mantidos pelos provedores de infraestrutura | coletados automaticamente |

Quando você entra com Google ou Apple, recebemos apenas os dados que o provedor libera: e-mail, nome e identificador. Com Apple, você pode ocultar o e-mail real; nesse caso recebemos um endereço de retransmissão da Apple.

Não pedimos documentos, dados bancários, localização precisa nem dados sensíveis. Não use campos de texto do jogo para registrar dados sensíveis seus ou de outras pessoas.

## 3. Para que usamos e com qual base legal

| Finalidade | Base legal (LGPD, art. 7º) |
|---|---|
| Criar e manter a conta, autenticar o acesso e recuperar a senha | execução de contrato (inciso V) |
| Mostrar a cada participante o conteúdo da mesa a que foi convidado | execução de contrato (inciso V) |
| Enviar notificações push que você ativou | consentimento (inciso I), revogável nas preferências do app e do aparelho |
| Medir uso e erros para corrigir falhas e melhorar telas | legítimo interesse (inciso IX) |
| Prevenir fraude, abuso e acesso indevido | legítimo interesse (inciso IX) |
| Guardar o registro do aceite dos termos e cumprir obrigações legais | cumprimento de obrigação legal (inciso II) e exercício regular de direitos (inciso VI) |

Não vendemos dados pessoais e não os usamos para publicidade.

## 4. Com quem compartilhamos

- **Participantes da mesa:** o mestre e os co-mestres veem o codinome, o progresso e os dados de jogo dos agentes da mesa deles. Outros jogadores da mesma mesa podem ver codinomes e itens compartilhados pela narrativa.
- **Google (Firebase e Google Cloud):** hospedagem, autenticação, banco de dados, armazenamento de arquivos, funções de servidor, notificações push e métricas de uso, como operador que segue nossas instruções.
- **Apple e Google, como provedores de login:** quando você escolhe entrar com eles.
- **Have I Been Pwned (Pwned Passwords):** ao criar ou trocar a senha, o app calcula um resumo criptográfico (SHA-1) da senha no seu aparelho e envia só os 5 primeiros caracteres desse resumo, para conferir se a senha aparece em vazamentos conhecidos. A senha e o resumo completo nunca saem do aparelho, e a consulta não leva e-mail nem identificador da conta.
- **Autoridades:** quando houver ordem judicial ou obrigação legal.

## 5. Transferência internacional

Os servidores do Google Cloud usados pelo LimboOS podem ficar fora do Brasil, inclusive nos Estados Unidos. A transferência segue o art. 33 da LGPD, apoiada nas cláusulas contratuais de proteção de dados oferecidas pelo Google.

## 6. Por quanto tempo guardamos

- Dados de conta e de jogo: enquanto a conta existir.
- Conteúdo criado pelo mestre: enquanto a pasta existir ou até ser apagado por ele.
- Métricas de uso: pelo prazo de retenção configurado no Google Analytics, de no máximo 14 meses, associadas a identificadores técnicos.
- Registro de aceite dos termos: por até 5 anos após o encerramento da conta, para comprovar o consentimento.
- Cópias de segurança: até 30 dias após a exclusão do dado de origem.

## 7. Seus direitos

Pelo art. 18 da LGPD, você pode pedir a qualquer momento:

- confirmação de que tratamos seus dados e acesso a eles;
- correção de dados incompletos, inexatos ou desatualizados;
- anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;
- portabilidade dos dados a outro fornecedor;
- eliminação dos dados tratados com base no consentimento;
- informação sobre com quem compartilhamos seus dados;
- revogação do consentimento dado para notificações ou outros usos opcionais.

Envie o pedido para **{{contactEmail}}** a partir do e-mail da conta. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).

## 8. Segurança

O acesso aos dados passa por regras de servidor que limitam cada pessoa à própria conta e às mesas para as quais foi convidada. Senhas são guardadas pelo Firebase Authentication em formato que não permite a leitura, e nós nunca temos acesso a elas. Senhas novas precisam ter pelo menos 12 caracteres e são recusadas quando aparecem em vazamentos conhecidos. Mensagens de erro de login e de recuperação não revelam se um e-mail tem conta. As conexões usam criptografia (HTTPS).

Nenhum sistema é invulnerável. Se houver incidente de segurança que possa causar risco relevante, avisaremos os titulares afetados e a ANPD, como manda a LGPD.

## 9. Crianças e adolescentes

O LimboOS não é destinado a menores de 13 anos. Adolescentes entre 13 e 17 anos só devem usar o serviço com autorização de um responsável, e tratamos os dados deles no seu melhor interesse, conforme o art. 14 da LGPD. Se você é responsável e acredita que uma criança criou conta, escreva para o contato acima para que a conta seja excluída.

## 10. Cookies e armazenamento local

O LimboOS não usa cookies de publicidade. O app guarda no seu navegador ou aparelho a sessão de login, preferências (idioma, mesa ativa, volume) e cópias temporárias de conteúdo para funcionar com conexão ruim. As métricas do Firebase Analytics usam identificadores do próprio app.

## 11. Alterações desta política

Mudanças relevantes geram uma nova versão, apresentada no próximo acesso. A data de vigência fica no topo do documento.
