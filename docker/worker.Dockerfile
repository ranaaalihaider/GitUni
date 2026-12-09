FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/config/package.json ./packages/config/
COPY services/worker/package.json ./services/worker/

RUN npm install --workspace=@gituni/worker --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages/contracts ./packages/contracts
COPY packages/config ./packages/config
COPY services/worker ./services/worker

USER node
CMD ["npm", "--workspace=@gituni/worker", "run", "start"]
