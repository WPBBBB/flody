FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.mjs ./
ENV NODE_ENV=production
ENV PORT=8080
ENV AUTH_DIR=/data/auth
EXPOSE 8080
CMD ["npm", "start"]
