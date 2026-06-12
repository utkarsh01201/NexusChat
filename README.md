# NexusChat

NexusChat is a real-time messaging application supporting both Group and Private Chats. The project features two main components:
1. **Web Client & Server**: A modern, responsive web application powered by Node.js, Express, Socket.io, and MongoDB Atlas.
2. **Desktop Client (Java Swing)**: A legacy Java Swing client (`SwingChat`) that connects to the chat infrastructure.

## Features

- **Real-Time Messaging:** Powered by WebSockets via Socket.io.
- **Global Room:** A default room where all registered users can chat.
- **Custom Groups:** Create your own groups, invite users, and generate invite links.
- **Role Management:** Group creators and admins can promote or demote other users.
- **Private Direct Messaging:** 1-on-1 private messaging in separate popup windows.
- **Authentication:** Secure user registration and login system.
- **Persistent Storage:** Chat history and user data are stored securely in MongoDB Atlas.

## Tech Stack

### Web Environment (`/web`)
- **Backend:** Node.js, Express.js, Socket.io, MongoDB Native Driver
- **Frontend:** Vanilla HTML, CSS, JavaScript
- **Database:** MongoDB Atlas

### Desktop Environment
- **Frontend:** Java Swing
- **Database Connection:** MongoDB Java Driver, MySQL Connector

## Installation and Setup (Web Version)

1. Navigate to the `web` directory:
   ```bash
   cd web
   ```
2. Install the required Node.js dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   node server.js
   ```
4. Open your browser and navigate to `http://localhost:3000`

## Author
**Utkarsh Vatshayan**
