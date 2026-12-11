FROM node:24-alpine
WORKDIR /app
COPY src ./src
ENV DATA_DIR=/data
VOLUME /data
EXPOSE 5174
CMD ["node", "src/server.ts"]
