// Chat Application - Client Side
class ChatApplication {
    constructor() {
        this.socket = null;
        this.currentUser = null;
        this.currentRoom = 'General';
        this.typingTimeout = null;
        this.messageCount = 0;
        this.users = [];
        
        this.initialize();
    }

    initialize() {
        console.log('🚀 Chat Application Initialized');
        
        this.cacheElements();
        this.setupEventListeners();
        this.showNotification('Welcome! Enter your name to join chat', 'info');
        
        // Check if username exists in localStorage
        const savedUsername = localStorage.getItem('chatUsername');
        if (savedUsername) {
            this.usernameInput.value = savedUsername;
        }
    }

    cacheElements() {
        // Login Screen Elements
        this.loginScreen = document.getElementById('loginScreen');
        this.chatScreen = document.getElementById('chatScreen');
        this.usernameInput = document.getElementById('username');
        this.roomSelect = document.getElementById('roomSelect');
        this.joinBtn = document.getElementById('joinBtn');
        
        // Chat Screen Elements
        this.currentUserEl = document.getElementById('currentUser');
        this.roomList = document.getElementById('roomList');
        this.usersList = document.getElementById('usersList');
        this.userCount = document.getElementById('userCount');
        this.roomTitle = document.getElementById('roomTitle');
        this.roomDescription = document.getElementById('roomDescription');
        this.typingIndicator = document.getElementById('typingIndicator');
        this.typingUser = document.getElementById('typingUser');
        this.messageCountEl = document.querySelector('#messageCount span');
        this.messagesContainer = document.getElementById('messagesContainer');
        this.messageInput = document.getElementById('messageInput');
        this.sendBtn = document.getElementById('sendBtn');
        this.leaveBtn = document.getElementById('leaveBtn');
        this.charCount = document.getElementById('charCount');
        this.notification = document.getElementById('notification');
    }

    setupEventListeners() {
        // Join chat
        this.joinBtn.addEventListener('click', () => this.joinChat());
        this.usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.joinChat();
        });
        
        // Send message
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        
        // Typing indicator
        this.messageInput.addEventListener('input', () => this.handleTyping());
        
        // Character count
        this.messageInput.addEventListener('input', () => {
            const length = this.messageInput.value.length;
            this.charCount.textContent = `${length}/500`;
            
            // Enable/disable send button
            this.sendBtn.disabled = length === 0;
        });
        
        // Leave chat
        this.leaveBtn.addEventListener('click', () => this.leaveChat());
        
        // Auto-resize textarea
        this.messageInput.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = (this.scrollHeight) + 'px';
        });
        
        // Handle page unload
        window.addEventListener('beforeunload', () => {
            if (this.socket) {
                this.socket.disconnect();
            }
        });
    }

    joinChat() {
        const username = this.usernameInput.value.trim();
        const room = this.roomSelect.value;
        
        if (!username) {
            this.showNotification('Please enter your name', 'error');
            this.usernameInput.focus();
            return;
        }
        
        if (username.length < 3) {
            this.showNotification('Username must be at least 3 characters', 'error');
            this.usernameInput.focus();
            return;
        }
        
        // Save username to localStorage
        localStorage.setItem('chatUsername', username);
        
        // Connect to Socket.IO server
        this.socket = io();
        
        // Store current user info
        this.currentUser = username;
        this.currentRoom = room;
        
        // Update UI
        this.currentUserEl.textContent = username;
        this.updateRoomDisplay(room);
        
        // Hide login, show chat
        this.loginScreen.style.display = 'none';
        this.chatScreen.style.display = 'block';
        
        // Setup socket event handlers
        this.setupSocketHandlers();
        
        // Join the room
        this.socket.emit('join', { username, room });
        
        this.showNotification(`Welcome ${username}!`, 'success');
        
        // Focus message input
        setTimeout(() => {
            this.messageInput.focus();
        }, 100);
    }

    setupSocketHandlers() {
        // Connection established
        this.socket.on('connect', () => {
            console.log('✅ Connected to server');
            this.showNotification('Connected to chat server', 'success');
        });

        // Available rooms
        this.socket.on('availableRooms', (rooms) => {
            this.updateRoomList(rooms);
        });

        // Welcome message
        this.socket.on('welcome', (data) => {
            this.addSystemMessage(data.message);
            this.roomTitle.textContent = data.room;
            this.roomDescription.textContent = this.getRoomDescription(data.room);
        });

        // Message history
        this.socket.on('messageHistory', (history) => {
            this.messageCount = history.length;
            this.messageCountEl.textContent = this.messageCount;
            
            // Clear and load history
            this.messagesContainer.innerHTML = '';
            history.forEach(msg => {
                if (msg.type === 'system') {
                    this.addSystemMessage(msg.text);
                } else {
                    const isSent = msg.user === this.currentUser;
                    this.addMessage(msg, isSent);
                }
            });
        });

        // New message received
        this.socket.on('newMessage', (message) => {
            const isSent = message.user === this.currentUser;
            this.addMessage(message, isSent);
            this.messageCount++;
            this.messageCountEl.textContent = this.messageCount;
        });

        // User joined
        this.socket.on('userJoined', (data) => {
            this.addSystemMessage(`${data.username} joined the chat`);
        });

        // User left
        this.socket.on('userLeft', (data) => {
            this.addSystemMessage(`${data.username} left the chat`);
        });

        // Room users update
        this.socket.on('roomUsers', (data) => {
            this.updateUsersList(data.users);
            this.userCount.textContent = data.users.length;
            this.users = data.users;
        });

        // Typing indicators
        this.socket.on('userTyping', (username) => {
            if (username !== this.currentUser) {
                this.showTypingIndicator(username);
            }
        });

        this.socket.on('userStoppedTyping', () => {
            this.hideTypingIndicator();
        });

        // Room changed
        this.socket.on('roomChanged', (data) => {
            this.currentRoom = data.room;
            this.roomTitle.textContent = data.room;
            this.roomDescription.textContent = this.getRoomDescription(data.room);
            this.addSystemMessage(data.message);
            
            // Update room list active state
            document.querySelectorAll('.room-item').forEach(item => {
                if (item.textContent.includes(data.room)) {
                    item.classList.add('active');
                } else {
                    item.classList.remove('active');
                }
            });
        });

        // Private message
        this.socket.on('privateMessage', (data) => {
            this.showNotification(`Private message from ${data.from}: ${data.text}`, 'info');
        });

        // Error handling
        this.socket.on('error', (error) => {
            this.showNotification(error, 'error');
        });

        // Disconnection
        this.socket.on('disconnect', () => {
            this.showNotification('Disconnected from server', 'error');
            this.addSystemMessage('Connection lost. Reconnecting...');
        });
    }

    sendMessage() {
        const message = this.messageInput.value.trim();
        
        if (!message) return;
        
        if (this.socket) {
            this.socket.emit('sendMessage', message);
            
            // Clear input
            this.messageInput.value = '';
            this.messageInput.style.height = 'auto';
            this.charCount.textContent = '0/500';
            this.sendBtn.disabled = true;
            
            // Stop typing indicator
            if (this.typingTimeout) {
                clearTimeout(this.typingTimeout);
                this.typingTimeout = null;
            }
            this.socket.emit('stopTyping');
        }
    }

    handleTyping() {
        if (!this.socket || !this.messageInput.value.trim()) {
            if (this.typingTimeout) {
                clearTimeout(this.typingTimeout);
                this.typingTimeout = null;
                this.socket?.emit('stopTyping');
            }
            return;
        }
        
        // Clear previous timeout
        if (this.typingTimeout) {
            clearTimeout(this.typingTimeout);
        } else {
            // First typing event
            this.socket.emit('typing');
        }
        
        // Set timeout to stop typing indicator
        this.typingTimeout = setTimeout(() => {
            this.socket.emit('stopTyping');
            this.typingTimeout = null;
        }, 2000);
    }

    updateRoomDisplay(room) {
        const roomNames = {
            'General': 'General Chat',
            'Technology': 'Technology',
            'Gaming': 'Gaming',
            'Music': 'Music',
            'Random': 'Random'
        };
        
        this.roomTitle.textContent = room;
        this.roomDescription.textContent = this.getRoomDescription(room);
    }

    getRoomDescription(room) {
        const descriptions = {
            'General': 'General discussions and conversations',
            'Technology': 'Tech talk, programming, and gadgets',
            'Gaming': 'Video games and gaming culture',
            'Music': 'Music discussions and recommendations',
            'Random': 'Casual chat about anything'
        };
        return descriptions[room] || 'Chat room';
    }

    updateRoomList(rooms) {
        this.roomList.innerHTML = '';
        
        rooms.forEach(room => {
            const roomItem = document.createElement('div');
            roomItem.className = 'room-item';
            if (room === this.currentRoom) {
                roomItem.classList.add('active');
            }
            roomItem.innerHTML = `
                <i class="fas fa-hashtag"></i>
                <span>${room}</span>
            `;
            
            roomItem.addEventListener('click', () => {
                if (room !== this.currentRoom && this.socket) {
                    this.socket.emit('changeRoom', room);
                }
            });
            
            this.roomList.appendChild(roomItem);
        });
    }

    updateUsersList(users) {
        this.usersList.innerHTML = '';
        
        if (users.length === 0) {
            const emptyItem = document.createElement('div');
            emptyItem.className = 'user-item';
            emptyItem.textContent = 'No users online';
            this.usersList.appendChild(emptyItem);
            return;
        }
        
        users.forEach(user => {
            const userItem = document.createElement('div');
            userItem.className = 'user-item';
            
            // Highlight current user
            if (user.username === this.currentUser) {
                userItem.innerHTML = `<strong>${user.username} (You)</strong>`;
            } else {
                userItem.textContent = user.username;
                
                // Add double-click for private message (optional)
                userItem.style.cursor = 'pointer';
                userItem.title = 'Double-click to send private message';
                userItem.addEventListener('dblclick', () => {
                    this.showNotification(`Private messaging coming soon!`, 'info');
                });
            }
            
            this.usersList.appendChild(userItem);
        });
    }

    addMessage(message, isSent = false) {
        // Remove welcome message if it exists
        const welcomeMessage = this.messagesContainer.querySelector('.welcome-message');
        if (welcomeMessage) {
            welcomeMessage.remove();
        }
        
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isSent ? 'sent' : 'received'}`;
        
        const time = message.timestamp || new Date().toLocaleTimeString([], { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
        
        messageDiv.innerHTML = `
            <div class="message-header">
                <span class="message-username">${message.user}</span>
                <span class="message-time">${time}</span>
            </div>
            <div class="message-content">${this.escapeHtml(message.text)}</div>
        `;
        
        this.messagesContainer.appendChild(messageDiv);
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    addSystemMessage(text) {
        // Remove welcome message if it exists
        const welcomeMessage = this.messagesContainer.querySelector('.welcome-message');
        if (welcomeMessage) {
            welcomeMessage.remove();
        }
        
        const messageDiv = document.createElement('div');
        messageDiv.className = 'system-message';
        messageDiv.innerHTML = `
            <div class="message-content">${text}</div>
        `;
        
        this.messagesContainer.appendChild(messageDiv);
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    showTypingIndicator(username) {
        this.typingUser.textContent = username;
        this.typingIndicator.style.display = 'flex';
        
        // Auto-hide after 3 seconds (safety)
        setTimeout(() => {
            this.hideTypingIndicator();
        }, 3000);
    }

    hideTypingIndicator() {
        this.typingIndicator.style.display = 'none';
    }

    showNotification(message, type = 'info') {
        this.notification.textContent = message;
        this.notification.className = 'notification show';
        
        if (type === 'success') {
            this.notification.classList.add('success');
        } else if (type === 'error') {
            this.notification.classList.add('error');
        }
        
        // Hide after 3 seconds
        setTimeout(() => {
            this.notification.classList.remove('show');
        }, 3000);
    }

    leaveChat() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
        
        // Reset state
        this.currentUser = null;
        this.currentRoom = 'General';
        this.messageCount = 0;
        this.users = [];
        
        // Reset UI
        this.chatScreen.style.display = 'none';
        this.loginScreen.style.display = 'flex';
        this.usernameInput.value = localStorage.getItem('chatUsername') || '';
        this.usernameInput.focus();
        
        // Clear messages
        this.messagesContainer.innerHTML = `
            <div class="welcome-message">
                <i class="fas fa-comment-dots"></i>
                <h3>Welcome to the chat!</h3>
                <p>Start a conversation with others in real-time.</p>
            </div>
        `;
        
        // Reset counters
        this.messageCountEl.textContent = '0';
        this.userCount.textContent = '0';
        this.usersList.innerHTML = '<div class="user-item">No users online</div>';
        this.messageInput.value = '';
        this.charCount.textContent = '0/500';
        
        this.showNotification('You have left the chat', 'info');
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize the chat application when page loads
document.addEventListener('DOMContentLoaded', () => {
    window.chatApp = new ChatApplication();
});

// Handle connection errors
window.addEventListener('error', (event) => {
    console.error('Global error:', event.error);
    if (window.chatApp) {
        window.chatApp.showNotification('Connection error. Please refresh.', 'error');
    }
});

// Handle offline/online status
window.addEventListener('online', () => {
    if (window.chatApp) {
        window.chatApp.showNotification('Internet connection restored', 'success');
    }
});

window.addEventListener('offline', () => {
    if (window.chatApp) {
        window.chatApp.showNotification('Internet connection lost', 'error');
    }
});

console.log(`
╔══════════════════════════════════════════╗
║     CHAT APPLICATION - INTERNSHIP TASK 2 ║
╚══════════════════════════════════════════╝
✅ Real-time messaging with Socket.IO
✅ Multiple chat rooms
✅ Typing indicators
✅ Online users list
✅ Message history
✅ Responsive design
`);