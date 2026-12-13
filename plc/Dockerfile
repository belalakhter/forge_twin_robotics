FROM node:24-slim AS compiler
ARG PROGRAM
WORKDIR /plc
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*
RUN echo '{"private":true,"type":"module"}' > package.json && npm install https://github.com/Autonomy-Logic/STruCpp/releases/download/v1.0.0/strucpp-1.0.0.tgz
COPY station.st tests.st build.mjs ./
RUN npx strucpp station.st --test tests.st
COPY ${PROGRAM}.st ./
RUN node build.mjs ${PROGRAM} generated

FROM ghcr.io/autonomy-logic/openplc-runtime:v4.4.1
ARG UNIT
COPY --from=compiler /plc/generated core/generated
COPY image.conf ./
COPY modbus_slave.json core/src/drivers/plugins/python/modbus_slave/modbus_slave_config.json
COPY modbus_master.json core/src/drivers/plugins/python/modbus_master/modbus_master.json
RUN sed -i "s/UNIT/${UNIT}/" core/src/drivers/plugins/python/modbus_master/modbus_master.json \
 && grep modbus plugins_default.conf | sed 's/,0,0,/,1,0,/' > plugins.conf \
 && mkdir -p build && bash scripts/compile.sh && bash scripts/compile-clean.sh
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=12 CMD python3 -c "import socket; socket.create_connection(('127.0.0.1', 502), 2)"
