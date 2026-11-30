FROM nginx:alpine
COPY docs/ /usr/share/nginx/html/
COPY docker-entrypoint-env.sh /docker-entrypoint.d/40-env-config.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-env-config.sh && chmod +x /docker-entrypoint.d/40-env-config.sh
EXPOSE 80
