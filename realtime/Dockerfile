FROM node:20-alpine
WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

# Hardening: permissões e usuário não-privilegiado
RUN chown -R node:node /app
USER node

COPY --chown=node:node . .

EXPOSE 3001
CMD ["node", "src/index.js"]
