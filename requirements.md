# OPERAÇÃO: INFILTRADO — Requisitos

## Objetivo

Criar um jogo presencial de dedução social para amigos e familiares, jogado pelo navegador em celulares Android, sem instalação de aplicativo e sem depender de um organizador conduzindo a partida.

## Restrições técnicas

- HTML5, CSS3 e JavaScript puro.
- Firebase Realtime Database como camada de sincronização quando configurado.
- Não usar React, Angular, Vue, Node.js, Firebase Authentication, Cloud Functions ou Firebase Storage.
- Hospedagem compatível com GitHub Pages ou Firebase Hosting.
- Interface em português do Brasil.
- Responsivo, com foco em telas pequenas e toque.

## Requisitos de produto

1. **Tela inicial:** nome OPERAÇÃO: INFILTRADO e CTA INICIAR JOGO.
2. **Configuração:** participantes, assassinos, policiais, missões por jogador, mínimo de missões para voto, duração, discussão, votação, meta coletiva e prisões por policial.
3. **Validação:** impedir combinações impossíveis e alertar quando não houver locais suficientes para missões sem repetição por participante.
4. **Locais persistentes:** CRUD não destrutivo; locais ativos/inativos; ID permanente; nome editável; QR reutilizável; data de cadastro.
5. **QR Codes:** gerar apenas quando ausentes, visualizar, selecionar locais, imprimir em A4 com 4 ou 6 por folha, sem regenerar IDs na reimpressão.
6. **Missões:** exclusivamente leitura de QR Code. Uma leitura válida conclui automaticamente a missão e atualiza o progresso.
7. **Personagens:** sorteio respeitando configuração; assassinos conhecem outros assassinos; policiais permanecem secretos; personagem começa oculto ao recarregar e pode ser ocultado/revelado.
8. **Partida:** lobby, código/link de sala, entrada de cada participante escolhendo o próprio nome, sorteio de personagens e missões somente quando todos estiverem presentes, participante individual, cronômetro compartilhado, missão, progresso e estado.
9. **Assassinato:** assassinos vivos podem selecionar vítimas elegíveis, sem duplicação, autoalvo, alvos eliminados ou detidos.
10. **Policial:** policiais vivos podem prender dentro do limite configurado; prisão inicia reunião e pausa a partida.
11. **Denúncia:** qualquer jogador vivo pode denunciar corpo; só a primeira denúncia válida abre reunião.
12. **Reunião:** discussão e votação unificadas; ações bloqueadas; resultado agregado; votos secretos; empate sem eliminação.
13. **Vitória:** sobreviventes por assassinos eliminados ou meta coletiva; assassinos por paridade ou tempo esgotado; policiais contam como sobreviventes.
14. **Administração discreta:** menu secundário para pausar, retomar, encerrar e resolver problemas excepcionais.
15. **Privacidade:** não mostrar papel de outros jogadores nem em alertas gerais; jogador eliminado não usa funções normais.
16. **Histórico:** registrar eventos essenciais para depuração e retomada.

## Escopo implementado nesta versão

A versão inicial inclui o fluxo completo em modo demonstrável no navegador, com persistência local para que a experiência seja testável imediatamente e um adaptador de Firebase pronto para configuração. A leitura por câmera utiliza `html5-qrcode` quando disponível e mantém entrada manual de token para testes controlados; a missão é concluída no momento da leitura válida, sem botão de confirmação adicional. A impressão usa `jsPDF` quando carregado e fallback de impressão do navegador.

## Decisões explícitas

- A ausência de Firebase configurado não bloqueia a revisão visual e funcional do fluxo; o banner indica claramente “modo demonstração local”.
- Não há autenticação na primeira versão, conforme solicitado; a privacidade de papéis é de interface, não uma garantia criptográfica.
- O cronômetro é salvo como estado central e recalculado por timestamps. Com Firebase configurado, a mesma estrutura é compartilhada pela sala.
