# RoomSync ⚡ - API de Gerenciamento de Salas em Tempo Real

Este projeto consiste em uma API RESTful robusta integrada com WebSockets para sincronização de estado concorrente e comunicação bidirecional em tempo real. Desenvolvido com **FastAPI**, **SQLAlchemy** e estruturado para suportar escalabilidade, conteinerização com **Docker** e autenticação segura baseada em tokens **JWT**.

---

## 🛠️ Tecnologias e Recursos Utilizados

- **Core**: Python 3.11+, FastAPI (Uvicorn).
- **Banco de Dados & ORM**: PostgreSQL (Produção/Docker) / SQLite (Local/Dev) com SQLAlchemy.
- **Segurança**: Hashing de senhas com `passlib` (bcrypt) e tokens de autenticação `PyJWT`.
- **Comunicação Bidirecional**: WebSockets nativos do FastAPI para sincronização instantânea.
- **Interface Web**: Interface SPA embutida utilizando HTML5, CSS3 moderno (estética Dark Mode, Glassmorphism, CSS Variables) e JavaScript puro (ES6) para testes rápidos e dinâmicos de concorrência.
- **Infraestrutura**: Configurações de `Dockerfile` e `docker-compose.yml` para orquestração simplificada.

---

## 🚀 Como Executar o Projeto

Você pode rodar o projeto de duas formas: **Localmente** (com banco SQLite em arquivo) ou via **Docker Compose** (com banco PostgreSQL).

### Opção 1: Rodar Localmente (Desenvolvimento Rápido)

1. **Clone o repositório** e acesse a pasta raiz do projeto.
2. **Crie um ambiente virtual (venv)**:
   ```bash
   python -m venv venv
   ```
3. **Ative o ambiente virtual**:
   - No Windows (PowerShell):
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```
   - No Linux/MacOS:
     ```bash
     source venv/bin/activate
     ```
4. **Instale as dependências**:
   ```bash
   pip install -r requirements.txt
   ```
5. **Execute a aplicação**:
   ```bash
   python run.py
   ```
6. O servidor estará acessível em: **[http://localhost:8000](http://localhost:8000)**.

---

### Opção 2: Rodar via Docker Compose (Completo com PostgreSQL)

Certifique-se de possuir o [Docker](https://www.docker.com/) instalado em sua máquina.

1. Abra o terminal na raiz do projeto.
2. Execute o comando para compilar as imagens e iniciar os serviços:
   ```bash
   docker compose up --build
   ```
3. O Docker iniciará automaticamente dois contêineres:
   - Um banco de dados **PostgreSQL** rodando na porta `5432`.
   - A API do **RoomSync** rodando na porta `8000` (aguardando a inicialização do banco).
4. O servidor estará acessível em: **[http://localhost:8000](http://localhost:8000)**.

---

## 🖥️ Como Testar Conexões

### Método Recomendado: Usando a Interface SPA Integrada

Para testar a concorrência e sincronização de forma extremamente simples:
1. Abra duas abas ou janelas diferentes no seu navegador em `http://localhost:8000`.
2. Em cada aba, crie um usuário diferente (ex: `usuario_a` e `usuario_b`) e faça o login.
3. Na primeira aba, crie uma sala (ex: "Mesa de RPG"). Um código PIN único de 6 caracteres (como `X9T2W1`) será gerado.
4. Na segunda aba, cole o código gerado no campo "Código PIN da Sala" e clique em "Ingressar".
5. Ambas as abas se conectarão via WebSocket.
6. Digite mensagens no chat ou use os botões **🎲 D6**, **🎲 D20** ou **🎲 D100** para simular ações rápidas. As mensagens e rolagens aparecerão instantaneamente em ambas as abas!
7. Ao fechar a aba ou clicar em "Sair da Sala", uma notificação do sistema informará aos outros membros em tempo real.

---

### Método 2: Testando pelo Postman

Para testar manualmente as chamadas REST e conexões WebSocket no Postman:

#### 1. Fluxo de Autenticação e Salas (REST HTTP)
- **Cadastro (Register)**:
  - **Método**: `POST`
  - **URL**: `http://localhost:8000/api/auth/register`
  - **Body (JSON)**:
    ```json
    {
      "username": "tester",
      "password": "supersecretpass"
    }
    ```
- **Login**:
  - **Método**: `POST`
  - **URL**: `http://localhost:8000/api/auth/login`
  - **Body (JSON)**:
    ```json
    {
      "username": "tester",
      "password": "supersecretpass"
    }
    ```
  - *Copie o `access_token` retornado no JSON.*

- **Criar Sala (Create Room)**:
  - **Método**: `POST`
  - **URL**: `http://localhost:8000/api/rooms`
  - **Headers**: Adicione `Authorization: Bearer <seu_token_aqui>`
  - **Body (JSON)**:
    ```json
    {
      "name": "Sala de Testes Postman"
    }
    ```
  - *Copie o código (`code`) retornado no JSON da sala.*

- **Ingressar na Sala (Join Room)**:
  - **Método**: `POST`
  - **URL**: `http://localhost:8000/api/rooms/join`
  - **Headers**: Adicione `Authorization: Bearer <seu_token_aqui>`
  - **Body (JSON)**:
    ```json
    {
      "code": "CÓDIGO_DA_SALA"
    }
    ```

---

#### 2. Conectando no Canal em Tempo Real (WebSockets no Postman)
1. No Postman, crie uma nova aba de requisição e escolha o tipo **WebSocket Request** (em vez de HTTP normal).
2. Configure a URL da conexão passando o token gerado como **Query Param** (necessário pois clientes web não conseguem passar cabeçalhos customizados nativamente):
   ```text
   ws://localhost:8000/ws/room/CÓDIGO_DA_SALA?token=SEU_TOKEN_DE_ACESSO_JWT
   ```
3. Clique em **Connect**.
4. Uma vez conectado, você verá a mensagem inicial do sistema no console de logs do Postman:
   `{"type": "system", "message": "Você se conectou ao canal de sincronização..."}`
5. Outros usuários na sala receberão uma notificação de status:
   `{"type": "status", "message": "Usuário tester entrou na sala", "username": "tester", "event": "join"}`

#### 3. Enviando Ações Sincronizadas
Com a aba do WebSocket aberta no Postman, você pode enviar dados estruturados em JSON no painel inferior. Escolha o formato **JSON** e envie:

- **Ação de Chat**:
  ```json
  {
    "type": "chat",
    "content": "Olá, estou testando WebSockets via Postman!"
  }
  ```
- **Ação de Lançamento de Dado**:
  ```json
  {
    "type": "dice_roll",
    "faces": 20
  }
  ```
  *(O servidor fará o cálculo do resultado da rolagem aleatoriamente e enviará o broadcast contendo o valor e a autoria da ação para todos os conectados).*
