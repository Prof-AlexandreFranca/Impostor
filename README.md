# OPERAÇÃO: INFILTRADO

Jogo presencial de dedução social para navegador, com missões exclusivamente por leitura de QR Code.

## Rodar localmente

O projeto é estático e não precisa de build. Em um ambiente com Python 3:

```bash
python3 preview_server.py
```

Abra `http://localhost:3000`. A câmera do navegador exige contexto seguro (`https://`) ou `localhost`; caso a permissão não esteja disponível, a tela da missão mantém uma entrada de token para validar o fluxo.

## Configurar Firebase Realtime Database

1. Crie um projeto no Firebase Console.
2. Ative somente o Realtime Database.
3. No Firebase Console, registre uma aplicação Web e copie a configuração.
4. Preencha `firebase-config.js`, mantendo vazios os campos de Authentication, Storage e Functions porque esta versão não os utiliza.
5. Publique as regras do Realtime Database limitando o acesso à sala e ao participante. A primeira versão não usa Firebase Authentication, então a privacidade dos papéis continua sendo uma proteção de interface, não uma garantia contra inspeção técnica.

A aplicação usa `rooms/{roomId}` para sincronização de sala e `locations/{locationId}` para o cadastro permanente quando o Firebase está configurado. Sem configuração, o mesmo modelo roda em `localStorage` como modo de demonstração e fica claramente identificado na interface.

Depois da configuração, a sala gera uma URL própria no formato `/sala/{roomId}`. O criador compartilha esse link; todos os participantes, incluindo o criador, abrem o mesmo endereço e escolhem seus nomes no lobby. Quando todos entram, o sorteio é executado.

## Publicar

### GitHub Pages

- Suba o conteúdo do repositório para uma branch publicada.
- Mantenha `index.html`, `404.html`, `style.css`, módulos `.js`, `firebase-config.js`, `public/manus-routes.json` e `assets/icon.png` na raiz/paths indicados.
- O `404.html` permite que as rotas `/partida`, `/locais`, `/sala/...` e `/jogador/...` voltem para a aplicação em hosts estáticos.

### Firebase Hosting

```bash
firebase init hosting
firebase deploy --only hosting
```

Escolha a pasta do projeto como public directory e habilite rewrite de SPA para `index.html` quando o CLI perguntar. Não ative Cloud Functions ou Storage.

## Testes

```bash
node --experimental-default-type=module --test tests/game.test.mjs
```

Os testes cobrem validação de regras, distribuição sem repetição, conclusão de missão, assassinato, maioria absoluta em votação e condição de vitória.

## Arquivos principais

- `index.html`: shell e bibliotecas leves de QR/PDF.
- `style.css`: identidade visual mobile-first.
- `app.js`: navegação e camada de apresentação.
- `game.js`: regras puras e estado da partida.
- `locations.js`: cadastro permanente e QR Codes.
- `missions.js`: validação de leituras.
- `meetings.js`: fases e temporização de reuniões.
- `qr-reader.js`: câmera.
- `pdf-generator.js`: impressão A4.
- `firebase-config.js`: configuração opcional do Firebase.
- `architecture.md`: modelo visual e de dados.
- `requirements.md`: requisitos consolidados.
