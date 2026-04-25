# smartbin-backend

Production-ready Node.js backend for an IoT smart bin system with RFID-based role-based access control.

## Features

- Express.js REST API
- MongoDB with Mongoose models
- MQTT integration for RFID scan processing
- RBAC authorization with role permissions
- Scan event logging
- CORS + Morgan middleware

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env`.
3. Start server:
   ```bash
   npm run dev
   ```

## API

- `POST /users`
- `GET /users`
- `GET /logs`

## MQTT

- Subscribes to: `smartbin/rfid`
- Publishes to: `smartbin/response/{bin_id}`
