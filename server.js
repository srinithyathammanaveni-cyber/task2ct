const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

// Initialize Express app
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Store active users and messages
const users = new Map(); // socket.id -> { username, room }
const messageHistory = new Map(); // room -> array of messages
const rooms = ['General', 'Technology', 'Gaming', 'Music', 'Random'];

// Initialize message history for each room
rooms.forEach(room => messageHistory.set(room, []));

// Socket.IO connection handling
io.on('connection', (socket) => {
    console.log('🔗 New client connected:', socket.id);

    // Send available rooms to client
    socket.emit('availableRooms', rooms);

    // Handle user joining
    socket.on('join', (data) => {
        const { username, room } = data;
        
        // Validate username
        if (!username || username.trim().length < 3) {
            socket.emit('error', 'Username must be at least 3 characters');
            return;
        }

        const trimmedUsername = username.trim();
        const selectedRoom = room || 'General';

        // Store user info
        users.set(socket.id, {
            id: socket.id,
            username: trimmedUsername,
            room: selectedRoom,
            joinedAt: new Date()
        });

        // Join the room
        socket.join(selectedRoom);

        // Send welcome message
        socket.emit('welcome', {
            message: `Welcome to ${selectedRoom} chat, ${trimmedUsername}!`,
            room: selectedRoom
        });

        // Send message history to new user
        const history = messageHistory.get(selectedRoom) || [];
        socket.emit('messageHistory', history);

        // Notify others in room
        socket.to(selectedRoom).emit('userJoined', {
            username: trimmedUsername,
            timestamp: new Date().toLocaleTimeString()
        });

        // Add system message to history
        const systemMessage = {
            id: Date.now(),
            user: 'System',
            text: `${trimmedUsername} joined the chat`,
            timestamp: new Date().toLocaleTimeString(),
            type: 'system'
        };
        messageHistory.get(selectedRoom).push(systemMessage);
        
        // Keep only last 100 messages
        if (messageHistory.get(selectedRoom).length > 100) {
            messageHistory.get(selectedRoom).shift();
        }

        // Update room users list
        updateRoomUsers(selectedRoom);

        console.log(`👤 ${trimmedUsername} joined ${selectedRoom}`);
    });

    // Handle chat messages
    socket.on('sendMessage', (message) => {
        const user = users.get(socket.id);
        
        if (!user) {
            socket.emit('error', 'You need to join first');
            return;
        }

        if (!message || message.trim().length === 0) {
            return;
        }

        const messageData = {
            id: Date.now(),
            user: user.username,
            userId: socket.id,
            text: message.trim(),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            room: user.room
        };

        // Store in message history
        messageHistory.get(user.room).push(messageData);
        
        // Keep only last 100 messages
        if (messageHistory.get(user.room).length > 100) {
            messageHistory.get(user.room).shift();
        }

        // Broadcast to room
        io.to(user.room).emit('newMessage', messageData);
        
        console.log(`💬 ${user.username}: ${message.trim()}`);
    });

    // Handle typing indicator
    socket.on('typing', () => {
        const user = users.get(socket.id);
        if (user) {
            socket.to(user.room).emit('userTyping', user.username);
        }
    });

    socket.on('stopTyping', () => {
        const user = users.get(socket.id);
        if (user) {
            socket.to(user.room).emit('userStoppedTyping');
        }
    });

    // Handle room change
    socket.on('changeRoom', (newRoom) => {
        const user = users.get(socket.id);
        
        if (user && user.room !== newRoom) {
            // Leave old room
            socket.leave(user.room);
            
            // Notify old room
            socket.to(user.room).emit('userLeft', {
                username: user.username,
                timestamp: new Date().toLocaleTimeString()
            });

            // Add system message to old room
            const leaveMessage = {
                id: Date.now(),
                user: 'System',
                text: `${user.username} left the chat`,
                timestamp: new Date().toLocaleTimeString(),
                type: 'system'
            };
            messageHistory.get(user.room).push(leaveMessage);

            // Update user's room
            user.room = newRoom;
            users.set(socket.id, user);
            
            // Join new room
            socket.join(newRoom);
            
            // Notify new room
            socket.to(newRoom).emit('userJoined', {
                username: user.username,
                timestamp: new Date().toLocaleTimeString()
            });

            // Add system message to new room
            const joinMessage = {
                id: Date.now(),
                user: 'System',
                text: `${user.username} joined the chat`,
                timestamp: new Date().toLocaleTimeString(),
                type: 'system'
            };
            messageHistory.get(newRoom).push(joinMessage);

            // Send new room's history
            socket.emit('messageHistory', messageHistory.get(newRoom));

            // Send room change confirmation
            socket.emit('roomChanged', {
                room: newRoom,
                message: `You joined ${newRoom}`
            });

            // Update users lists for both rooms
            updateRoomUsers(user.room);
            updateRoomUsers(newRoom);
        }
    });

    // Handle private message
    socket.on('privateMessage', (data) => {
        const user = users.get(socket.id);
        const targetSocket = users.get(data.targetId);
        
        if (user && targetSocket) {
            const messageData = {
                id: Date.now(),
                user: user.username,
                text: data.message,
                timestamp: new Date().toLocaleTimeString(),
                private: true
            };
            
            socket.emit('privateMessage', { ...messageData, to: targetSocket.username });
            io.to(data.targetId).emit('privateMessage', { ...messageData, from: user.username });
        }
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        
        if (user) {
            // Notify room
            io.to(user.room).emit('userLeft', {
                username: user.username,
                timestamp: new Date().toLocaleTimeString()
            });

            // Add system message
            const leaveMessage = {
                id: Date.now(),
                user: 'System',
                text: `${user.username} left the chat`,
                timestamp: new Date().toLocaleTimeString(),
                type: 'system'
            };
            messageHistory.get(user.room).push(leaveMessage);

            // Remove user
            users.delete(socket.id);

            // Update room users
            updateRoomUsers(user.room);

            console.log(`❌ ${user.username} disconnected`);
        }
    });

    // Function to update room users list
    function updateRoomUsers(room) {
        const roomUsers = Array.from(users.values())
            .filter(user => user.room === room)
            .map(user => ({
                username: user.username,
                id: user.id,
                joinedAt: user.joinedAt
            }));

        io.to(room).emit('roomUsers', {
            room: room,
            users: roomUsers
        });
    }
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📡 Socket.IO ready for real-time communication`);
    console.log(`👥 Available rooms: ${rooms.join(', ')}`);
});