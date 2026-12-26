FROM node:22-alpine
WORKDIR /app
COPY package.json LICENSE README.md SKILL.md openapi.json ./
COPY bin ./bin
COPY src ./src
ENTRYPOINT ["node", "bin/macro-pulse.mjs"]
CMD ["brief"]
