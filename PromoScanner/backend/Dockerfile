FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app

# Copy pom.xml first to resolve and cache dependencies
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Copy source code and build package
COPY src ./src
RUN mvn package -DskipTests -B

FROM eclipse-temurin:17-jdk-alpine
RUN apk add --no-cache python3 py3-openpyxl
COPY --from=build /app/target/*.jar app.jar
COPY scripts/build_3abas.py /app/build_3abas.py
COPY scripts/gerar_relatorio_semanal.py /app/gerar_relatorio_semanal.py
COPY scripts/compilar_portal.py /app/compilar_portal.py
ENTRYPOINT ["java","-jar","/app.jar"]