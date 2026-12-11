FROM node:22-alpine

WORKDIR /app

# Copy application source (zero external npm dependencies required)
COPY package.json ./
COPY public ./public
COPY server ./server
COPY firebase ./firebase

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
ENV GEMINI_DEFAULT_MODEL=gemini-3.8-flash

EXPOSE 8080

CMD ["node", "server/index.js"]
