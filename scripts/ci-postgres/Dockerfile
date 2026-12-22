# Disposable CI database only. Pin both the server and the extension source.
FROM postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325 AS server
RUN apk upgrade --no-cache

FROM server AS vector
# pgvector v1.0.0
ADD --checksum=sha256:da29e434fa3eca443878bd6f7995b1ed9479130185a83d5e8dd7214e940dc247 https://codeload.github.com/pgvector/pgvector/tar.gz/5ffa949c3f286ec8fe3b37ec4c17dd24d2522afc /tmp/vector.tar.gz
RUN apk add --no-cache build-base \
    && mkdir /src \
    && tar -xzf /tmp/vector.tar.gz -C /src --strip-components=1 \
    && make -C /src -j2 with_llvm=no OPTFLAGS= \
    && make -C /src install with_llvm=no DESTDIR=/install

FROM server
COPY --from=vector /install/usr/local/lib/postgresql/vector.so /usr/local/lib/postgresql/
COPY --from=vector /install/usr/local/share/postgresql/extension/vector* /usr/local/share/postgresql/extension/
RUN grep -F "default_version = '1.0.0'" "$(pg_config --sharedir)/extension/vector.control"
