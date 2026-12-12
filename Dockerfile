FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ENV NODE_ENV=production
ENV APP_PORT=3377

EXPOSE 3377

CMD ["sh", "-c", "npm run migrations:run && npm start"]
