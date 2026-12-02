FROM node:22-slim

WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . ./
RUN npm run build

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
EXPOSE 8080
CMD ["sh", "-c", "npm start -- --hostname 0.0.0.0 --port ${PORT:-8080}"]
