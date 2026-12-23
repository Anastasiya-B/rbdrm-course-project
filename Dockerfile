FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm ci --workspace=backend

COPY backend ./backend

RUN npm run build --workspace=backend

WORKDIR /app/backend

CMD ["node", "dist/main.js"]
