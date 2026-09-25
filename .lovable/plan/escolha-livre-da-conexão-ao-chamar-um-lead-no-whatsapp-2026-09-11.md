# Escolha livre da conexão ao chamar um lead no WhatsApp

## Objetivo
Permitir que Ronan — e qualquer usuário autorizado da empresa — escolha, a cada novo contato, por qual número/conexão ativa deseja chamar o lead, mesmo quando o histórico desse lead nasceu em outra conexão.

A conexão anterior continuará preservada no histórico. Não será necessário transferir leads nem alterar em massa seus vínculos atuais.

## Estado confirmado
- A GRC possui **duas conexões WhatsApp por QR ativas** e **uma conexão WhatsApp Oficial ativa**.
- Ronan possui **282 leads** atualmente; entre eles há histórico tanto no WhatsApp por QR quanto no Oficial.
- O diálogo “Nova Conversa WhatsApp” já lista as conexões ativas da empresa e envia a escolha feita.
- Porém, o serviço atual procura primeiro qualquer conversa do mesmo telefone, sem separar pela conexão escolhida. Ao encontrá-la, pode trocar a conexão registrada naquela conversa, misturando históricos.
- Alguns atalhos “WhatsApp” da lista ainda abrem `wa.me` diretamente e não exibem o seletor da plataforma.

## Regra proposta
1. **A escolha feita em “Enviar por” será soberana para aquele contato.**
2. Ao escolher uma conexão:
   - reutilizar somente uma conversa existente do mesmo lead/telefone **naquela mesma conexão**;
   - se o lead só tiver conversa em outra conexão, criar uma nova conversa para a conexão escolhida;
   - nunca substituir a conexão de origem de uma conversa já existente.
3. As conversas ficam separadas por caixa/número, mantendo histórico e rastreabilidade corretos.
4. A conversa aberta fica atribuída ao usuário que iniciou o contato, respeitando a trava já existente quando outra pessoa está atendendo aquela mesma conversa.
5. Somente conexões ativas da própria empresa aparecem como opção.

## Alterações previstas

### 1. Padronizar os botões “WhatsApp”
- Fazer os atalhos da listagem desktop e mobile abrirem o mesmo diálogo “Nova Conversa WhatsApp”.
- Manter o lead e telefone já preenchidos.
- Exibir todas as conexões ativas da empresa para escolha: WhatsApp por QR e WhatsApp Oficial.

### 2. Corrigir a criação/reutilização da conversa
- Ajustar `start-whatsapp-conversation` para localizar conversas pelo conjunto:
  - empresa;
  - telefone/lead;
  - provedor;
  - conexão escolhida.
- Impedir que uma conversa do WhatsApp Oficial seja convertida para QR, ou vice-versa.
- Preservar mensagens, responsável e conexão das conversas anteriores.
- Manter a validação de conexão ativa e pertencente à empresa.

### 3. Tratar a primeira mensagem conforme o canal
- WhatsApp por QR: permitir texto livre normalmente.
- WhatsApp Oficial: respeitar a regra Meta da janela de 24 horas; fora da janela, não enviar texto livre e orientar o uso de template aprovado.
- Se o usuário apenas abrir a conversa sem primeira mensagem, criar/abrir a caixa correta sem disparar mensagem.

### 4. Atualizar a navegação após iniciar
- Abrir diretamente no Inbox a conversa correspondente à conexão escolhida.
- Mostrar claramente no retorno qual número/provedor foi utilizado.

## Validação
Testar com um lead do Ronan que já tenha histórico no WhatsApp Oficial:
1. Selecionar uma conexão QR e iniciar contato.
2. Confirmar que nasce uma conversa QR separada, sem alterar a conversa Oficial.
3. Repetir escolhendo a mesma conexão QR e confirmar que a conversa correta é reutilizada.
4. Escolher a conexão Oficial e confirmar que volta para a conversa Oficial.
5. Repetir pelos botões da lista desktop, mobile e detalhes do lead.
6. Confirmar bloqueio de conexão inativa, isolamento por empresa e atribuição correta ao Ronan.

## Publicação e impacto
- **Sem migration e sem alteração estrutural no banco.**
- **Sem movimentação em massa dos 282 leads.**
- Publicar somente o frontend e a Edge Function `start-whatsapp-conversation` após os testes.
- As conversas existentes permanecem intactas; a nova regra vale ao iniciar contatos daqui para frente.
