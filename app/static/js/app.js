const API_URL = window.location.origin;
const WS_PROTOCOL = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const WS_URL = `${WS_PROTOCOL}//${window.location.host}`;

// Estado da Aplicação
let token = localStorage.getItem('token');
let username = localStorage.getItem('username');
let currentRoomCode = null;
let socket = null;
let isRegisterMode = false;

// DOM Elements
const authPanel = document.getElementById('auth-panel');
const dashboardPanel = document.getElementById('dashboard-panel');
const roomPanel = document.getElementById('room-panel');
const headerUserInfo = document.getElementById('header-user-info');
const loggedUsername = document.getElementById('logged-username');
const btnLogout = document.getElementById('btn-logout');

const authTitle = document.getElementById('auth-title');
const authForm = document.getElementById('auth-form');
const btnAuthSubmit = document.getElementById('btn-auth-submit');
const toggleAuthMode = document.getElementById('toggle-auth-mode');
const inputUsername = document.getElementById('username');
const inputPassword = document.getElementById('password');

const createRoomForm = document.getElementById('create-room-form');
const newRoomName = document.getElementById('new-room-name');
const joinRoomForm = document.getElementById('join-room-form');
const roomPin = document.getElementById('room-pin');
const roomsListContainer = document.getElementById('rooms-list-container');

const activeRoomName = document.getElementById('active-room-name');
const activeRoomCode = document.getElementById('active-room-code');
const activeRoomHost = document.getElementById('active-room-host');
const btnLeaveRoom = document.getElementById('btn-leave-room');
const membersContainer = document.getElementById('members-container');
const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatMessageInput = document.getElementById('chat-message-input');
const toastContainer = document.getElementById('toast-container');

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
    checkAuth();
    setupEventListeners();
});

// Checa estado de autenticação
function checkAuth() {
    token = localStorage.getItem('token');
    username = localStorage.getItem('username');
    
    if (token && username) {
        authPanel.classList.add('hidden');
        headerUserInfo.classList.remove('hidden');
        loggedUsername.innerText = username;
        
        if (currentRoomCode) {
            showPanel(roomPanel);
        } else {
            showPanel(dashboardPanel);
            loadRooms();
        }
    } else {
        localStorage.clear();
        headerUserInfo.classList.add('hidden');
        showPanel(authPanel);
    }
}

// Alternar entre painéis visíveis
function showPanel(panel) {
    authPanel.classList.add('hidden');
    dashboardPanel.classList.add('hidden');
    roomPanel.classList.add('hidden');
    panel.classList.remove('hidden');
}

// Configura eventos de cliques e submissões
function setupEventListeners() {
    // Alternar modo Login / Registro
    toggleAuthMode.addEventListener('click', () => {
        isRegisterMode = !isRegisterMode;
        if (isRegisterMode) {
            authTitle.innerText = "Criar Nova Conta";
            btnAuthSubmit.innerText = "Cadastrar";
            toggleAuthMode.parentElement.innerHTML = 'Já tem uma conta? <span id="toggle-auth-mode">Entre aqui</span>';
        } else {
            authTitle.innerText = "Entrar na Conta";
            btnAuthSubmit.innerText = "Acessar Conta";
            toggleAuthMode.parentElement.innerHTML = 'Não tem uma conta? <span id="toggle-auth-mode">Cadastre-se</span>';
        }
        // Re-vincula o escutador já que o HTML interno foi substituído
        document.getElementById('toggle-auth-mode').addEventListener('click', () => {
            toggleAuthMode.click();
        });
    });

    // Submissão do Formulário de Login/Cadastro
    authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const user = inputUsername.value.trim();
        const pass = inputPassword.value;
        
        const endpoint = isRegisterMode ? '/api/auth/register' : '/api/auth/login';
        
        try {
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: user, password: pass })
            });
            
            const data = await response.json();
            
            if (!response.ok) {
                throw new Error(data.detail || 'Ocorreu um erro.');
            }
            
            if (isRegisterMode) {
                showToast("Conta criada com sucesso! Faça login.", "success");
                isRegisterMode = false;
                checkAuth(); // Reseta para login
            } else {
                localStorage.setItem('token', data.access_token);
                localStorage.setItem('username', user);
                showToast(`Bem-vindo, ${user}!`, "success");
                checkAuth();
            }
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // Logout
    btnLogout.addEventListener('click', () => {
        if (socket) {
            socket.close();
        }
        localStorage.clear();
        currentRoomCode = null;
        checkAuth();
        showToast("Sessão encerrada.", "success");
    });

    // Criar Sala
    createRoomForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const roomName = newRoomName.value.trim();
        
        try {
            const response = await fetch(`${API_URL}/api/rooms`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ name: roomName })
            });
            
            const data = await response.json();
            
            if (!response.ok) {
                throw new Error(data.detail || 'Falha ao criar sala.');
            }
            
            showToast("Sala criada com sucesso!", "success");
            newRoomName.value = '';
            // Conecta diretamente na sala criada
            enterRoom(data.code, data.name, username);
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // Entrar na sala via Código
    joinRoomForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = roomPin.value.trim().toUpperCase();
        
        try {
            const response = await fetch(`${API_URL}/api/rooms/join`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ code: code })
            });
            
            const data = await response.json();
            
            if (!response.ok) {
                throw new Error(data.detail || 'Falha ao entrar na sala.');
            }
            
            roomPin.value = '';
            showToast(`Entrou na sala: ${data.name}`, "success");
            enterRoom(data.code, data.name, data.host_username);
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // Sair da Sala Ativa
    btnLeaveRoom.addEventListener('click', async () => {
        if (!currentRoomCode) return;
        
        try {
            const response = await fetch(`${API_URL}/api/rooms/leave`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ code: currentRoomCode })
            });
            
            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.detail || 'Erro ao sair da sala.');
            }
            
            showToast("Você saiu da sala.", "success");
            
            if (socket) {
                socket.close();
                socket = null;
            }
            
            currentRoomCode = null;
            checkAuth();
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // Enviar mensagem de chat via WebSocket
    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const message = chatMessageInput.value.trim();
        
        if (!message) return;
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            showToast("Sem conexão ativa no WebSocket.", "error");
            return;
        }
        
        socket.send(JSON.stringify({
            type: "chat",
            content: message
        }));
        
        // Renderiza localmente a própria mensagem de forma instantânea para menor latência percebida
        appendMessage({
            type: "chat",
            username: username,
            content: message
        }, true);
        
        chatMessageInput.value = '';
        chatMessageInput.focus();
    });
}

// Exibir lista de salas ativas
async function loadRooms() {
    try {
        const response = await fetch(`${API_URL}/api/rooms`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!response.ok) {
            throw new Error('Falha ao carregar salas.');
        }
        
        const rooms = await response.json();
        roomsListContainer.innerHTML = '';
        
        if (rooms.length === 0) {
            roomsListContainer.innerHTML = `
                <div class="text-center" style="color: var(--text-muted); padding-top: 2rem;">
                    Nenhuma sala ativa no momento. Seja o primeiro a criar uma!
                </div>
            `;
            return;
        }
        
        rooms.forEach(room => {
            const card = document.createElement('div');
            card.className = 'room-card';
            card.innerHTML = `
                <div class="room-info">
                    <h4>${room.name}</h4>
                    <p>Código PIN: <span class="room-code-tag">${room.code}</span> | Criador: ${room.host_username}</p>
                </div>
                <button class="btn btn-sm btn-secondary" onclick="directJoin('${room.code}')">Ingressar</button>
            `;
            roomsListContainer.appendChild(card);
        });
    } catch (error) {
        showToast(error.message, "error");
    }
}

// Ingressar direto clicando no botão do card
window.directJoin = async function(code) {
    roomPin.value = code;
    joinRoomForm.dispatchEvent(new Event('submit'));
};

// Lógica de entrada na Sala e ativação de conexões WebSockets
function enterRoom(code, name, host) {
    currentRoomCode = code;
    activeRoomName.innerText = name;
    activeRoomCode.innerText = code;
    activeRoomHost.innerText = host;
    
    // Limpar o chat anterior
    chatMessages.innerHTML = '';
    
    // Conectar WebSocket
    connectWebSocket(code);
    
    // Carregar membros ativos via REST API
    loadRoomMembers(code);
    
    // Exibe a tela da sala
    showPanel(roomPanel);
}

// Carregar participantes ativos da sala
async function loadRoomMembers(code) {
    try {
        const response = await fetch(`${API_URL}/api/rooms/${code}/members`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!response.ok) {
            throw new Error('Erro ao carregar membros da sala.');
        }
        
        const members = await response.json();
        membersContainer.innerHTML = '';
        
        members.forEach(member => {
            const item = document.createElement('div');
            const isSelf = member.username === username ? ' is-self' : '';
            item.className = `member-item${isSelf}`;
            item.innerHTML = `🟢 ${member.username} ${member.username === username ? '(você)' : ''}`;
            membersContainer.appendChild(item);
        });
    } catch (error) {
        console.error(error);
    }
}

// Conectar ao canal WebSocket correspondente da sala
function connectWebSocket(code) {
    if (socket) {
        socket.close();
    }
    
    const wsUrl = `${WS_URL}/ws/room/${code}?token=${encodeURIComponent(token)}`;
    socket = new WebSocket(wsUrl);
    
    socket.onopen = () => {
        console.log(`Conectado com sucesso ao canal WebSocket da sala ${code}`);
        // Mensagem de log interna
        appendMessage({
            type: "system",
            message: "Você se conectou ao canal de sincronização em tempo real.",
            event: "join"
        });
    };
    
    socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        
        // Se for uma atualização de status (join/leave), recarrega a lista de membros
        if (data.type === "status") {
            loadRoomMembers(code);
            appendMessage(data);
        } else {
            // Outros broadcasts de eventos sincronizados
            appendMessage(data);
        }
    };
    
    socket.onclose = (event) => {
        console.log("WebSocket encerrado:", event);
        if (currentRoomCode === code) {
            appendMessage({
                type: "system",
                message: "Conexão em tempo real encerrada pelo servidor.",
                event: "leave"
            });
        }
    };
    
    socket.onerror = (error) => {
        console.error("Erro no WebSocket:", error);
        showToast("Erro na conexão em tempo real.", "error");
    };
}

// Lançamento de dados síncronos via WebSocket (Broadcast interativo)
window.rollDice = function(faces) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
        showToast("Conexão WebSocket indisponível.", "error");
        return;
    }
    
    socket.send(JSON.stringify({
        type: "dice_roll",
        faces: faces
    }));
};

// Renderizar mensagens no quadro de visualização
function appendMessage(data, isSelf = false) {
    const bubble = document.createElement('div');
    
    if (data.type === "status") {
        bubble.className = `message-bubble system ${data.event === 'leave' ? 'leave' : ''}`;
        bubble.innerText = data.message;
    } else if (data.type === "system") {
        bubble.className = `message-bubble system ${data.event === 'leave' ? 'leave' : ''}`;
        bubble.innerText = data.message;
    } else if (data.type === "chat") {
        // Se a mensagem foi originada por mim mesmo, ajusta o bubble no lado direito
        const side = (data.username === username || isSelf) ? 'outgoing' : 'incoming';
        
        // Ignora duplicados no broadcast se eu já inseri instantaneamente
        if (data.username === username && !isSelf) return;
        
        bubble.className = `message-bubble ${side}`;
        bubble.innerHTML = `
            <span class="sender">${data.username}</span>
            <span>${escapeHTML(data.content)}</span>
        `;
    } else if (data.type === "dice_roll") {
        bubble.className = "message-bubble dice-roll";
        bubble.innerHTML = `
            🎲 <strong>${data.username}</strong> rolou um <strong>D${data.faces}</strong> e obteve o valor: 
            <span class="dice-val">${data.result}</span>!
        `;
    }
    
    chatMessages.appendChild(bubble);
    // Auto-scroll suave
    chatMessages.scrollTo({
        top: chatMessages.scrollHeight,
        behavior: 'smooth'
    });
}

// Exibe balões Toast flutuantes
function showToast(message, type = "success") {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerText = message;
    
    toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slide-up 0.3s reverse forwards';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Segurança: Sanitizar inputs do chat
function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}
